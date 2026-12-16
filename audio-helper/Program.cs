using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace AudioLoopbackHelper;

internal static class Program
{
    private const int FftSize = 2048;
    private const int NumBars = 32;

    [MTAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 0 || args[0] == "--list-sessions")
        {
            return ListAudioSessions();
        }

        if (args[0] == "--capture")
        {
            uint targetPid = 0;
            if (args.Length > 1 && uint.TryParse(args[1], out uint parsed))
            {
                targetPid = parsed;
            }
            return RunCapture(targetPid);
        }

        if (args[0] == "--watch-display")
        {
            return WatchDisplayPower();
        }

        Console.Error.WriteLine("Usage: AudioLoopbackHelper --list-sessions | --capture <pid|0> | --watch-display");
        return 1;
    }

    private static int ListAudioSessions()
    {
        try
        {
            var sessions = new Dictionary<uint, SessionDto>();
            var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            // Collect sessions from both default Multimedia and Communications render devices
            foreach (int role in new[] { 1, 2 })
            {
                try
                {
                    int hr = enumerator.GetDefaultAudioEndpoint(0 /* eRender */, role, out var device);
                    if (hr != 0 || device == null) continue;

                    Guid mgrIid = typeof(IAudioSessionManager2).GUID;
                    hr = device.Activate(ref mgrIid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out object mgrObj);
                    if (hr != 0 || mgrObj is not IAudioSessionManager2 mgr) continue;

                    hr = mgr.GetSessionEnumerator(out var sessionEnum);
                    if (hr != 0 || sessionEnum == null) continue;

                    sessionEnum.GetCount(out int count);
                    for (int i = 0; i < count; i++)
                    {
                        try
                        {
                            sessionEnum.GetSession(i, out var ctrl);
                            if (ctrl is not IAudioSessionControl2 ctrl2) continue;

                            ctrl2.GetProcessId(out uint pid);
                            if (pid == 0) continue; // System Sounds

                            ctrl.GetState(out int state);
                            if (state == 2) continue; // Expired

                            ctrl.GetDisplayName(out string? dispName);
                            string procName = "";
                            string mainTitle = "";
                            try
                            {
                                using var p = Process.GetProcessById((int)pid);
                                procName = p.ProcessName;
                                mainTitle = p.MainWindowTitle ?? "";
                            }
                            catch
                            {
                                continue;
                            }

                            if (string.IsNullOrWhiteSpace(procName)) continue;
                            if (procName.Equals("AudioLoopbackHelper", StringComparison.OrdinalIgnoreCase)) continue;
                            if (procName.Equals("Nanoleaf Control Panel", StringComparison.OrdinalIgnoreCase)) continue;
                            if (procName.Equals("electron", StringComparison.OrdinalIgnoreCase)) continue;

                            uint rootPid = GetSameNameRootPid(pid, procName);
                            string rootTitle = mainTitle;
                            if (rootPid != pid)
                            {
                                try
                                {
                                    using var rp = Process.GetProcessById((int)rootPid);
                                    if (!string.IsNullOrWhiteSpace(rp.MainWindowTitle))
                                        rootTitle = rp.MainWindowTitle;
                                }
                                catch { }
                            }

                            string cleanLabel = !string.IsNullOrWhiteSpace(rootTitle)
                                ? rootTitle
                                : (!string.IsNullOrWhiteSpace(dispName) && !dispName.StartsWith("@"))
                                    ? dispName
                                    : procName;

                            string stateStr = state == 1 ? "active" : "idle";
                            if (!sessions.TryGetValue(rootPid, out var existing) || stateStr == "active")
                            {
                                sessions[rootPid] = new SessionDto(rootPid, procName, cleanLabel, stateStr);
                            }
                        }
                        catch
                        {
                            // Skip inaccessible session
                        }
                    }
                }
                catch
                {
                    // Skip unavailable role
                }
            }

            // Also include visible windowed apps that may start producing audio later (games, browsers, music players)
            var existingProcNames = new HashSet<string>(
                sessions.Values.Select(s => s.ProcessName),
                StringComparer.OrdinalIgnoreCase
            );
            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    if (p.Id == 0 || string.IsNullOrWhiteSpace(p.MainWindowTitle)) continue;
                    if (existingProcNames.Contains(p.ProcessName)) continue;
                    if (p.ProcessName.Equals("electron", StringComparison.OrdinalIgnoreCase)) continue;
                    if (p.ProcessName.Equals("Nanoleaf Control Panel", StringComparison.OrdinalIgnoreCase)) continue;
                    if (p.ProcessName.Equals("TextInputHost", StringComparison.OrdinalIgnoreCase)) continue;
                    if (p.ProcessName.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase)) continue;

                    sessions[(uint)p.Id] = new SessionDto((uint)p.Id, p.ProcessName, p.MainWindowTitle, "window");
                    existingProcNames.Add(p.ProcessName);
                }
                catch
                {
                    // Ignore protected processes
                }
                finally
                {
                    p.Dispose();
                }
            }

            var ordered = sessions.Values
                .GroupBy(s => s.ProcessName, StringComparer.OrdinalIgnoreCase)
                .Select(g => g.OrderBy(s => s.State == "active" ? 0 : s.State == "idle" ? 1 : 2).First())
                .OrderBy(s => s.State == "active" ? 0 : s.State == "idle" ? 1 : 2)
                .ThenBy(s => s.ProcessName, StringComparer.OrdinalIgnoreCase)
                .ToList();

            Console.WriteLine(JsonSerializer.Serialize(ordered));
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"LIST_ERROR:{ex.Message}");
            return 2;
        }
    }

    private static int RunCapture(uint targetPid)
    {
        // Exit automatically if parent closes stdin pipe
        var cts = new CancellationTokenSource();
        _ = Task.Run(() =>
        {
            try
            {
                while (Console.In.ReadLine() != null) { }
            }
            catch { }
            cts.Cancel();
        });

        IAudioClient? audioClient = null;
        IAudioCaptureClient? captureClient = null;
        IntPtr mixFmtPtr = IntPtr.Zero;
        bool needFreeMixFmt = false;

        try
        {
            int sampleRate = 48000;
            int channels = 2;
            int bitsPerSample = 32;
            bool isFloat = true;

            if (targetPid > 0)
            {
                audioClient = ActivateProcessLoopback(targetPid);
                // Process loopback uses caller-supplied PCM/Float format with AUTOCONVERTPCM
                var wfx = new WAVEFORMATEX
                {
                    wFormatTag = 3, // WAVE_FORMAT_IEEE_FLOAT
                    nChannels = 2,
                    nSamplesPerSec = 48000,
                    wBitsPerSample = 32,
                    nBlockAlign = 8,
                    nAvgBytesPerSec = 48000 * 8,
                    cbSize = 0,
                };
                mixFmtPtr = Marshal.AllocHGlobal(Marshal.SizeOf<WAVEFORMATEX>());
                Marshal.StructureToPtr(wfx, mixFmtPtr, false);
                needFreeMixFmt = true;

                const uint flags = 0x00020000 /* LOOPBACK */ | 0x80000000 /* AUTOCONVERTPCM */ | 0x08000000 /* SRC_DEFAULT_QUALITY */;
                Guid empty = Guid.Empty;
                int hr = audioClient.Initialize(0 /* SHARED */, flags, 200_000, 0, mixFmtPtr, ref empty);
                if (hr < 0) Marshal.ThrowExceptionForHR(hr);
            }
            else
            {
                var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
                int hr = enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 1 /* eMultimedia */, out var device);
                if (hr < 0 || device == null) Marshal.ThrowExceptionForHR(hr < 0 ? hr : unchecked((int)0x80004005));

                Guid clientIid = typeof(IAudioClient).GUID;
                hr = device!.Activate(ref clientIid, 23, IntPtr.Zero, out object clientObj);
                if (hr < 0) Marshal.ThrowExceptionForHR(hr);
                audioClient = (IAudioClient)clientObj;

                hr = audioClient.GetMixFormat(out mixFmtPtr);
                if (hr < 0) Marshal.ThrowExceptionForHR(hr);

                var wfx = Marshal.PtrToStructure<WAVEFORMATEX>(mixFmtPtr);
                sampleRate = (int)wfx.nSamplesPerSec;
                channels = wfx.nChannels;
                bitsPerSample = wfx.wBitsPerSample;
                if (wfx.wFormatTag == 3)
                {
                    isFloat = true;
                }
                else if (wfx.wFormatTag == 0xFFFE) // WAVE_FORMAT_EXTENSIBLE
                {
                    Guid subFmt = Marshal.PtrToStructure<Guid>(IntPtr.Add(mixFmtPtr, 24));
                    isFloat = subFmt == new Guid("00000003-0000-0010-8000-00aa00389b71");
                }
                else
                {
                    isFloat = false;
                }

                const uint flags = 0x00020000 /* LOOPBACK */;
                Guid empty = Guid.Empty;
                hr = audioClient.Initialize(0 /* SHARED */, flags, 200_000, 0, mixFmtPtr, ref empty);
                if (hr < 0) Marshal.ThrowExceptionForHR(hr);
            }

            Guid captureIid = typeof(IAudioCaptureClient).GUID;
            int hrCap = audioClient.GetService(ref captureIid, out object capObj);
            if (hrCap < 0) Marshal.ThrowExceptionForHR(hrCap);
            captureClient = (IAudioCaptureClient)capObj;

            int hrStart = audioClient.Start();
            if (hrStart < 0) Marshal.ThrowExceptionForHR(hrStart);

            Console.WriteLine($"READY:{targetPid}:{sampleRate}");
            Console.Out.Flush();

            // Pre-allocate FFT & ring buffers
            float[] ring = new float[FftSize];
            int ringPos = 0;
            double[] window = new double[FftSize];
            for (int i = 0; i < FftSize; i++)
            {
                window[i] = 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (FftSize - 1)));
            }
            double[] real = new double[FftSize];
            double[] imag = new double[FftSize];
            double[] mag = new double[FftSize / 2];
            double[] bars = new double[NumBars];

            double binHz = (double)sampleRate / FftSize;
            double logMin = Math.Log10(32.0);
            double logMax = Math.Log10(Math.Min(14000.0, sampleRate / 2.0));

            int[] barStart = new int[NumBars];
            int[] barEnd = new int[NumBars];
            for (int b = 0; b < NumBars; b++)
            {
                double f0 = Math.Pow(10.0, logMin + (double)b / NumBars * (logMax - logMin));
                double f1 = Math.Pow(10.0, logMin + (double)(b + 1) / NumBars * (logMax - logMin));
                barStart[b] = Math.Max(1, (int)Math.Floor(f0 / binHz));
                barEnd[b] = Math.Min(FftSize / 2 - 1, Math.Max(barStart[b], (int)Math.Ceiling(f1 / binHz)));
            }

            var sb = new StringBuilder(256);
            var sw = Stopwatch.StartNew();
            long nextEmitMs = 0;

            while (!cts.IsCancellationRequested)
            {
                int hrPkg = captureClient.GetNextPacketSize(out uint packetFrames);
                if (hrPkg < 0) break;

                while (packetFrames > 0)
                {
                    int hrBuf = captureClient.GetBuffer(out IntPtr dataPtr, out uint numFrames, out uint bufFlags, out _, out _);
                    if (hrBuf < 0) break;

                    bool silent = (bufFlags & 0x2 /* AUDCLNT_BUFFERFLAGS_SILENT */) != 0;
                    int frames = (int)numFrames;

                    if (silent || dataPtr == IntPtr.Zero)
                    {
                        for (int f = 0; f < frames; f++)
                        {
                            ring[ringPos] = 0f;
                            ringPos = (ringPos + 1) & (FftSize - 1);
                        }
                    }
                    else
                    {
                        unsafe
                        {
                            if (isFloat && bitsPerSample == 32)
                            {
                                float* ptr = (float*)dataPtr;
                                for (int f = 0; f < frames; f++)
                                {
                                    float sum = 0f;
                                    int baseIdx = f * channels;
                                    for (int c = 0; c < channels; c++) sum += ptr[baseIdx + c];
                                    ring[ringPos] = sum / channels;
                                    ringPos = (ringPos + 1) & (FftSize - 1);
                                }
                            }
                            else if (!isFloat && bitsPerSample == 16)
                            {
                                short* ptr = (short*)dataPtr;
                                for (int f = 0; f < frames; f++)
                                {
                                    float sum = 0f;
                                    int baseIdx = f * channels;
                                    for (int c = 0; c < channels; c++) sum += ptr[baseIdx + c] / 32768f;
                                    ring[ringPos] = sum / channels;
                                    ringPos = (ringPos + 1) & (FftSize - 1);
                                }
                            }
                            else if (!isFloat && bitsPerSample == 24)
                            {
                                byte* ptr = (byte*)dataPtr;
                                for (int f = 0; f < frames; f++)
                                {
                                    float sum = 0f;
                                    int baseIdx = f * channels * 3;
                                    for (int c = 0; c < channels; c++)
                                    {
                                        int o = baseIdx + c * 3;
                                        int v = (ptr[o] | (ptr[o + 1] << 8) | (ptr[o + 2] << 16));
                                        if ((v & 0x800000) != 0) v |= unchecked((int)0xFF000000);
                                        sum += v / 8388608f;
                                    }
                                    ring[ringPos] = sum / channels;
                                    ringPos = (ringPos + 1) & (FftSize - 1);
                                }
                            }
                        }
                    }

                    captureClient.ReleaseBuffer(numFrames);
                    hrPkg = captureClient.GetNextPacketSize(out packetFrames);
                    if (hrPkg < 0) break;
                }

                long nowMs = sw.ElapsedMilliseconds;
                if (nowMs >= nextEmitMs)
                {
                    nextEmitMs = nowMs + 22; // ~45 FPS FFT stream

                    for (int i = 0; i < FftSize; i++)
                    {
                        int idx = (ringPos + i) & (FftSize - 1);
                        real[i] = ring[idx] * window[i];
                        imag[i] = 0.0;
                    }

                    ComputeFftInPlace(real, imag);

                    double invN = 2.0 / FftSize;
                    for (int i = 1; i < FftSize / 2; i++)
                    {
                        double m = Math.Sqrt(real[i] * real[i] + imag[i] * imag[i]) * invN;
                        double db = 20.0 * Math.Log10(m + 1e-9);
                        // Map -78 dB .. -12 dB -> 0 .. 1
                        double norm = (db + 78.0) / 66.0;
                        mag[i] = norm < 0 ? 0 : (norm > 1 ? 1 : norm);
                    }

                    sb.Clear();
                    sb.Append("B:");
                    for (int b = 0; b < NumBars; b++)
                    {
                        double peak = 0;
                        double sum = 0;
                        int c = barEnd[b] - barStart[b] + 1;
                        for (int i = barStart[b]; i <= barEnd[b]; i++)
                        {
                            double v = mag[i];
                            sum += v;
                            if (v > peak) peak = v;
                        }
                        double val = peak * 0.65 + (sum / c) * 0.35;
                        bars[b] = val;
                        if (b > 0) sb.Append(',');
                        sb.Append(val.ToString("0.000", CultureInfo.InvariantCulture));
                    }

                    Console.WriteLine(sb.ToString());
                    Console.Out.Flush();
                }

                Thread.Sleep(6);
            }

            audioClient.Stop();
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"CAPTURE_ERROR:{ex.Message}");
            return 3;
        }
        finally
        {
            if (mixFmtPtr != IntPtr.Zero)
            {
                if (needFreeMixFmt) Marshal.FreeHGlobal(mixFmtPtr);
                else Marshal.FreeCoTaskMem(mixFmtPtr);
            }
            if (captureClient != null) Marshal.ReleaseComObject(captureClient);
            if (audioClient != null) Marshal.ReleaseComObject(audioClient);
        }
    }

    private static IAudioClient ActivateProcessLoopback(uint targetPid)
    {
        var actParams = new AUDIOCLIENT_ACTIVATION_PARAMS
        {
            ActivationType = 1, // AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK
            ProcessLoopbackParams = new AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS
            {
                TargetProcessId = targetPid,
                ProcessLoopbackMode = 0, // INCLUDE_TARGET_PROCESS_TREE
            },
        };

        int size = Marshal.SizeOf<AUDIOCLIENT_ACTIVATION_PARAMS>();
        IntPtr blobPtr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(actParams, blobPtr, false);
            var propVar = new PROPVARIANT_BLOB
            {
                vt = 65, // VT_BLOB
                cbSize = (uint)size,
                pBlobData = blobPtr,
            };

            var handler = new ActivationHandler();
            Guid iidAudioClient = typeof(IAudioClient).GUID;
            int hr = ActivateAudioInterfaceAsync(
                "VAD\\Process_Loopback",
                ref iidAudioClient,
                ref propVar,
                handler,
                out _
            );
            if (hr < 0) Marshal.ThrowExceptionForHR(hr);

            return handler.WaitForClient(4000);
        }
        finally
        {
            Marshal.FreeHGlobal(blobPtr);
        }
    }

    private static void ComputeFftInPlace(double[] real, double[] imag)
    {
        int n = real.Length;
        int j = 0;
        for (int i = 0; i < n; i++)
        {
            if (i < j)
            {
                (real[i], real[j]) = (real[j], real[i]);
                (imag[i], imag[j]) = (imag[j], imag[i]);
            }
            int m = n >> 1;
            while (m >= 1 && j >= m)
            {
                j -= m;
                m >>= 1;
            }
            j += m;
        }

        for (int len = 2; len <= n; len <<= 1)
        {
            double ang = -2.0 * Math.PI / len;
            double wlenR = Math.Cos(ang);
            double wlenI = Math.Sin(ang);
            int half = len >> 1;
            for (int i = 0; i < n; i += len)
            {
                double wR = 1.0;
                double wI = 0.0;
                for (int k = 0; k < half; k++)
                {
                    int u = i + k;
                    int v = u + half;
                    double tR = real[v] * wR - imag[v] * wI;
                    double tI = real[v] * wI + imag[v] * wR;
                    real[v] = real[u] - tR;
                    imag[v] = imag[u] - tI;
                    real[u] += tR;
                    imag[u] += tI;
                    double nextWR = wR * wlenR - wI * wlenI;
                    wI = wR * wlenI + wI * wlenR;
                    wR = nextWR;
                }
            }
        }
    }

    private static int WatchDisplayPower()
    {
        // Creates a zero-overhead message-only window subscribed to Windows GUID_CONSOLE_DISPLAY_STATE.
        // Windows delivers PBT_POWERSETTINGCHANGE the instant displays power off (0), turn on (1), or dim (2).
        const uint WM_POWERBROADCAST = 0x0218;
        const uint PBT_POWERSETTINGCHANGE = 0x8013;
        const uint WM_QUIT_MSG = 0x0012;
        const int DEVICE_NOTIFY_WINDOW_HANDLE = 0;
        IntPtr HWND_MESSAGE = new(-3);
        Guid GUID_CONSOLE_DISPLAY_STATE = new("6fe69556-704a-47a0-8f24-c28d936fda47");

        string className = $"NcpDisplayWatch_{Environment.ProcessId}";
        IntPtr hwnd = IntPtr.Zero;
        IntPtr regHandle = IntPtr.Zero;
        int lastState = -1;

        WndProcDelegate wndProc = (h, msg, wParam, lParam) =>
        {
            if (msg == WM_POWERBROADCAST && (uint)wParam == PBT_POWERSETTINGCHANGE && lParam != IntPtr.Zero)
            {
                var setting = Marshal.PtrToStructure<POWERBROADCAST_SETTING>(lParam);
                if (setting.PowerSetting == GUID_CONSOLE_DISPLAY_STATE && setting.DataLength >= 4)
                {
                    int state = Marshal.ReadInt32(lParam, 20);
                    if (state != lastState)
                    {
                        lastState = state;
                        string label = state == 0 ? "OFF" : state == 1 ? "ON" : "DIM";
                        Console.WriteLine($"DISPLAY:{label}");
                        Console.Out.Flush();
                    }
                }
                return new IntPtr(1);
            }
            return DefWindowProcW(h, msg, wParam, lParam);
        };

        try
        {
            var wc = new WNDCLASSEXW
            {
                cbSize = (uint)Marshal.SizeOf<WNDCLASSEXW>(),
                lpfnWndProc = wndProc,
                hInstance = GetModuleHandleW(null),
                lpszClassName = className,
            };

            if (RegisterClassExW(ref wc) == 0)
            {
                Console.Error.WriteLine($"WATCH_ERROR:RegisterClassExW failed ({Marshal.GetLastWin32Error()})");
                return 4;
            }

            hwnd = CreateWindowExW(
                0,
                className,
                string.Empty,
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                IntPtr.Zero,
                wc.hInstance,
                IntPtr.Zero
            );

            if (hwnd == IntPtr.Zero)
            {
                Console.Error.WriteLine($"WATCH_ERROR:CreateWindowExW failed ({Marshal.GetLastWin32Error()})");
                return 5;
            }

            regHandle = RegisterPowerSettingNotification(hwnd, ref GUID_CONSOLE_DISPLAY_STATE, DEVICE_NOTIFY_WINDOW_HANDLE);
            if (regHandle == IntPtr.Zero)
            {
                Console.Error.WriteLine($"WATCH_ERROR:RegisterPowerSettingNotification failed ({Marshal.GetLastWin32Error()})");
                return 6;
            }

            // Exit cleanly when parent closes stdin pipe
            uint mainThreadId = GetCurrentThreadId();
            _ = Task.Run(() =>
            {
                try
                {
                    while (Console.In.ReadLine() != null) { }
                }
                catch { }
                PostThreadMessageW(mainThreadId, WM_QUIT_MSG, IntPtr.Zero, IntPtr.Zero);
            });

            Console.WriteLine("WATCH_READY");
            Console.Out.Flush();

            while (GetMessageW(out MSG m, IntPtr.Zero, 0, 0) > 0)
            {
                TranslateMessage(ref m);
                DispatchMessageW(ref m);
            }

            return 0;
        }
        finally
        {
            if (regHandle != IntPtr.Zero) UnregisterPowerSettingNotification(regHandle);
            if (hwnd != IntPtr.Zero) DestroyWindow(hwnd);
            GC.KeepAlive(wndProc);
        }
    }

    private delegate IntPtr WndProcDelegate(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WNDCLASSEXW
    {
        public uint cbSize;
        public uint style;
        public WndProcDelegate lpfnWndProc;
        public int cbClsExtra;
        public int cbWndExtra;
        public IntPtr hInstance;
        public IntPtr hIcon;
        public IntPtr hCursor;
        public IntPtr hbrBackground;
        public string? lpszMenuName;
        public string lpszClassName;
        public IntPtr hIconSm;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG
    {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int ptX;
        public int ptY;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct POWERBROADCAST_SETTING
    {
        public Guid PowerSetting;
        public uint DataLength;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandleW(string? lpModuleName);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern ushort RegisterClassExW(ref WNDCLASSEXW lpwcx);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateWindowExW(
        uint dwExStyle,
        string lpClassName,
        string lpWindowName,
        uint dwStyle,
        int x,
        int y,
        int nWidth,
        int nHeight,
        IntPtr hWndParent,
        IntPtr hMenu,
        IntPtr hInstance,
        IntPtr lpParam
    );

    [DllImport("user32.dll")]
    private static extern bool DestroyWindow(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr DefWindowProcW(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetMessageW(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref MSG lpMsg);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr DispatchMessageW(ref MSG lpMsg);

    [DllImport("user32.dll")]
    private static extern bool PostThreadMessageW(uint idThread, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr RegisterPowerSettingNotification(IntPtr hRecipient, ref Guid PowerSettingGuid, int Flags);

    [DllImport("user32.dll")]
    private static extern bool UnregisterPowerSettingNotification(IntPtr Handle);

    private sealed record SessionDto(uint Pid, string ProcessName, string Title, string State);

    private static uint GetSameNameRootPid(uint pid, string procName)
    {
        uint current = pid;
        for (int depth = 0; depth < 8; depth++)
        {
            uint parent = GetParentPid(current);
            if (parent == 0 || parent == current) break;
            try
            {
                using var p = Process.GetProcessById((int)parent);
                if (!p.ProcessName.Equals(procName, StringComparison.OrdinalIgnoreCase)) break;
                current = parent;
            }
            catch
            {
                break;
            }
        }
        return current;
    }

    private static uint GetParentPid(uint pid)
    {
        IntPtr hProc = OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, false, pid);
        if (hProc == IntPtr.Zero) return 0;
        try
        {
            var pbi = new PROCESS_BASIC_INFORMATION();
            int status = NtQueryInformationProcess(hProc, 0, ref pbi, Marshal.SizeOf<PROCESS_BASIC_INFORMATION>(), out _);
            return status == 0 ? (uint)pbi.InheritedFromUniqueProcessId : 0;
        }
        finally
        {
            CloseHandle(hProc);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PROCESS_BASIC_INFORMATION
    {
        public IntPtr Reserved1;
        public IntPtr PebBaseAddress;
        public IntPtr Reserved2_0;
        public IntPtr Reserved2_1;
        public IntPtr UniqueProcessId;
        public IntPtr InheritedFromUniqueProcessId;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    [DllImport("ntdll.dll")]
    private static extern int NtQueryInformationProcess(
        IntPtr processHandle,
        int processInformationClass,
        ref PROCESS_BASIC_INFORMATION processInformation,
        int processInformationLength,
        out int returnLength
    );

    [DllImport("Mmdevapi.dll", ExactSpelling = true, PreserveSig = true)]
    private static extern int ActivateAudioInterfaceAsync(
        [MarshalAs(UnmanagedType.LPWStr)] string deviceInterfacePath,
        ref Guid riid,
        ref PROPVARIANT_BLOB activationParams,
        IActivateAudioInterfaceCompletionHandler completionHandler,
        out IActivateAudioInterfaceAsyncOperation activationOperation
    );

    [StructLayout(LayoutKind.Sequential)]
    private struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS
    {
        public uint TargetProcessId;
        public uint ProcessLoopbackMode;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct AUDIOCLIENT_ACTIVATION_PARAMS
    {
        public uint ActivationType;
        public AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS ProcessLoopbackParams;
    }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    private struct PROPVARIANT_BLOB
    {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(2)] public ushort wReserved1;
        [FieldOffset(4)] public ushort wReserved2;
        [FieldOffset(6)] public ushort wReserved3;
        [FieldOffset(8)] public uint cbSize;
        [FieldOffset(16)] public IntPtr pBlobData;
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, uint dwStateMask, out IntPtr ppDevices);
        [PreserveSig]
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice
    {
        [PreserveSig]
        int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionManager2
    {
        int GetAudioSessionControl(IntPtr audioSessionGuid, uint streamFlags, out IntPtr sessionControl);
        int GetSimpleAudioVolume(IntPtr audioSessionGuid, uint streamFlags, out IntPtr audioVolume);
        [PreserveSig]
        int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnum);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionEnumerator
    {
        [PreserveSig]
        int GetCount(out int sessionCount);
        [PreserveSig]
        int GetSession(int sessionCount, out IAudioSessionControl session);
    }

    [ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionControl
    {
        [PreserveSig]
        int GetState(out int pRetVal);
        [PreserveSig]
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    }

    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioSessionControl2
    {
        [PreserveSig] int GetState(out int pRetVal);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        int GetGroupingParam(out Guid pRetVal);
        int SetGroupingParam(ref Guid @override, ref Guid eventContext);
        int RegisterAudioSessionNotification(IntPtr newNotifications);
        int UnregisterAudioSessionNotification(IntPtr newNotifications);
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        [PreserveSig] int GetProcessId(out uint pRetVal);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioClient
    {
        [PreserveSig]
        int Initialize(int shareMode, uint streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, ref Guid audioSessionGuid);
        int GetBufferSize(out uint pNumBufferFrames);
        int GetStreamLatency(out long phnsLatency);
        int GetCurrentPadding(out uint pNumPaddingFrames);
        int IsFormatSupported(int shareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
        [PreserveSig]
        int GetMixFormat(out IntPtr ppDeviceFormat);
        int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
        [PreserveSig]
        int Start();
        [PreserveSig]
        int Stop();
        int Reset();
        int SetEventHandle(IntPtr eventHandle);
        [PreserveSig]
        int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioCaptureClient
    {
        [PreserveSig]
        int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QpcPosition);
        [PreserveSig]
        int ReleaseBuffer(uint numFramesRead);
        [PreserveSig]
        int GetNextPacketSize(out uint pNumFramesInNextPacket);
    }

    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivateAudioInterfaceAsyncOperation
    {
        [PreserveSig]
        int GetActivateResult(out int activateResult, [MarshalAs(UnmanagedType.IUnknown)] out object activatedInterface);
    }

    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivateAudioInterfaceCompletionHandler
    {
        [PreserveSig]
        int ActivateCompleted(IActivateAudioInterfaceAsyncOperation activateOperation);
    }

    [ComVisible(true)]
    private sealed class ActivationHandler : IActivateAudioInterfaceCompletionHandler, IAgileObject
    {
        private readonly ManualResetEventSlim _done = new(false);
        private int _hr;
        private object? _result;

        public int ActivateCompleted(IActivateAudioInterfaceAsyncOperation activateOperation)
        {
            try
            {
                activateOperation.GetActivateResult(out _hr, out _result);
            }
            catch (Exception ex)
            {
                _hr = ex.HResult;
            }
            finally
            {
                _done.Set();
            }
            return 0;
        }

        public IAudioClient WaitForClient(int timeoutMs)
        {
            if (!_done.Wait(timeoutMs))
                throw new TimeoutException("Timed out activating process loopback audio interface.");
            if (_hr < 0)
                Marshal.ThrowExceptionForHR(_hr);
            return (IAudioClient)(_result ?? throw new InvalidOperationException("Null IAudioClient returned."));
        }
    }

    [ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAgileObject { }
}
