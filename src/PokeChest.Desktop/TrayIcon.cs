using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace PokeChest.Desktop;

internal sealed record TrayItem(string Label, Action Action);

/// <summary>
/// Ícone na bandeja do Windows, com menu. Roda numa thread própria, com o seu laço de mensagens.
/// Um item nulo vira separador; o primeiro item é o do duplo clique.
/// </summary>
[SupportedOSPlatform("windows")]
internal sealed class TrayIcon : IDisposable
{
    private const uint Destroy = 0x0002, Close = 0x0010, Null = 0x0000, LeftDoubleClick = 0x0203, RightUp = 0x0205;
    private const uint Callback = 0x8001;
    private const uint Add = 0, Delete = 2;
    private const uint FlagMessage = 1, FlagIcon = 2, FlagTip = 4;
    private const uint MenuString = 0, MenuSeparator = 0x800;
    private const uint ReturnCommand = 0x100, RightButton = 0x2;

    private delegate IntPtr WindowProcedure(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WindowClass
    {
        public uint Style;
        public WindowProcedure Procedure;
        public int ClassExtra, WindowExtra;
        public IntPtr Instance, Icon, Cursor, Background;
        public string? Menu;
        public string Name;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct IconData
    {
        public uint Size;
        public IntPtr Window;
        public uint Id, Flags, CallbackMessage;
        public IntPtr Icon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Tip;
        public uint State, StateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Info;
        public uint Version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string InfoTitle;
        public uint InfoFlags;
        public Guid Item;
        public IntPtr BalloonIcon;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Point { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct Msg
    {
        public IntPtr Window;
        public uint Message;
        public IntPtr WParam, LParam;
        public uint Time;
        public Point Point;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern ushort RegisterClassW(ref WindowClass definition);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateWindowExW(uint exStyle, string className, string title, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr parameter);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr DefWindowProcW(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetMessageW(out Msg message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")] private static extern bool TranslateMessage(ref Msg message);
    [DllImport("user32.dll")] private static extern IntPtr DispatchMessageW(ref Msg message);
    [DllImport("user32.dll")] private static extern void PostQuitMessage(int code);
    [DllImport("user32.dll")] private static extern bool PostMessageW(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern uint RegisterWindowMessageW(string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr LoadImageW(IntPtr instance, string name, uint type, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] private static extern IntPtr CreatePopupMenu();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool AppendMenuW(IntPtr menu, uint flags, nuint id, string? text);
    [DllImport("user32.dll")] private static extern bool DestroyMenu(IntPtr menu);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern int TrackPopupMenuEx(IntPtr menu, uint flags, int x, int y, IntPtr window, IntPtr parameters);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] private static extern bool Shell_NotifyIconW(uint message, ref IconData data);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetModuleHandleW(string? name);

    private readonly IReadOnlyList<TrayItem?> items;
    private readonly string iconPath;
    private readonly Thread thread;
    private readonly ManualResetEventSlim ready = new();
    // Guardado num campo para o coletor não recolher o delegate que o Windows usa.
    private WindowProcedure? procedure;
    private IconData data;
    private IntPtr window;
    private uint taskbarCreated;

    public TrayIcon(string iconPath, IReadOnlyList<TrayItem?> items)
    {
        this.iconPath = iconPath;
        this.items = items;
        thread = new Thread(Run) { IsBackground = true, Name = "bandeja" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        ready.Wait(TimeSpan.FromSeconds(3));
    }

    /// <summary>Falso se o Windows recusou o ícone: aí fechar a janela deve encerrar o app.</summary>
    public bool Visible { get; private set; }

    public void Dispose()
    {
        if (window != IntPtr.Zero) PostMessageW(window, Close, IntPtr.Zero, IntPtr.Zero);
        thread.Join(TimeSpan.FromSeconds(2));
    }

    private void Run()
    {
        var instance = GetModuleHandleW(null);
        procedure = Handle;
        var definition = new WindowClass { Procedure = procedure, Instance = instance, Name = "PokeChestTray" };
        RegisterClassW(ref definition);
        // Janela nunca mostrada: recebe os cliques do ícone e é dona do menu.
        window = CreateWindowExW(0, definition.Name, "PokeChest", 0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, instance, IntPtr.Zero);
        taskbarCreated = RegisterWindowMessageW("TaskbarCreated");

        const uint ImageIcon = 1, FromFile = 0x10;
        const int SmallWidth = 49, SmallHeight = 50;
        data = new IconData
        {
            Size = (uint)Marshal.SizeOf<IconData>(),
            Window = window,
            Id = 1,
            Flags = FlagMessage | FlagIcon | FlagTip,
            CallbackMessage = Callback,
            Icon = LoadImageW(IntPtr.Zero, iconPath, ImageIcon, GetSystemMetrics(SmallWidth), GetSystemMetrics(SmallHeight), FromFile),
            Tip = "PokeChest",
            Info = "",
            InfoTitle = "",
        };
        Visible = window != IntPtr.Zero && Shell_NotifyIconW(Add, ref data);
        ready.Set();

        while (GetMessageW(out var message, IntPtr.Zero, 0, 0) > 0)
        {
            TranslateMessage(ref message);
            DispatchMessageW(ref message);
        }
    }

    private IntPtr Handle(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam)
    {
        if (message == Callback)
        {
            var mouse = (uint)lParam.ToInt64();
            if (mouse == LeftDoubleClick) items.FirstOrDefault(item => item is not null)?.Action();
            else if (mouse == RightUp) ShowMenu(handle);
            return IntPtr.Zero;
        }

        if (message == Close)
        {
            Shell_NotifyIconW(Delete, ref data);
            DestroyWindow(handle);
            return IntPtr.Zero;
        }

        if (message == Destroy)
        {
            PostQuitMessage(0);
            return IntPtr.Zero;
        }

        // O Explorer reiniciou: o ícone precisa ser posto de novo.
        if (message == taskbarCreated && taskbarCreated != 0) Shell_NotifyIconW(Add, ref data);
        return DefWindowProcW(handle, message, wParam, lParam);
    }

    private void ShowMenu(IntPtr handle)
    {
        var menu = CreatePopupMenu();
        for (var i = 0; i < items.Count; i++)
        {
            if (items[i] is { } item) AppendMenuW(menu, MenuString, (nuint)(i + 1), item.Label);
            else AppendMenuW(menu, MenuSeparator, 0, null);
        }

        GetCursorPos(out var point);
        // Sem isto o menu não fecha ao clicar fora.
        SetForegroundWindow(handle);
        var chosen = TrackPopupMenuEx(menu, ReturnCommand | RightButton, point.X, point.Y, handle, IntPtr.Zero);
        PostMessageW(handle, Null, IntPtr.Zero, IntPtr.Zero);
        DestroyMenu(menu);

        if (chosen > 0 && chosen <= items.Count) items[chosen - 1]?.Action();
    }
}
