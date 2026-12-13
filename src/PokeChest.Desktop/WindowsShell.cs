using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace PokeChest.Desktop;

/// <summary>O pouco de Win32 que a janela precisa: esconder, mostrar e sair da barra de tarefas.</summary>
[SupportedOSPlatform("windows")]
internal static class WindowsShell
{
    private const int Hide = 0, Show = 5, Restore = 9;
    private const int ExtendedStyle = -20;
    private const long ToolWindow = 0x80, AppWindow = 0x40000;

    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);

    private const int Owner = -8, Procedure = -4;
    private const uint PositionChanging = 0x0046, NonClientDestroy = 0x0082;
    private const uint NoSize = 0x1, NoMove = 0x2, NoZOrder = 0x4, NoActivate = 0x10;
    private static readonly IntPtr Bottom = 1;

    private delegate IntPtr WindowProcedure(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPosition
    {
        public IntPtr Window, InsertAfter;
        public int X, Y, Width, Height;
        public uint Flags;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowW(string className, string? title);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr CallWindowProcW(IntPtr previous, IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    // Os delegates ficam aqui enquanto a janela existir, para o coletor não os recolher.
    private static readonly Dictionary<IntPtr, WindowProcedure> Pinned = [];

    /// <summary>
    /// Prende a janela à área de trabalho: ela passa a pertencer ao desktop (continua visível no Win+D)
    /// e não sobe na frente das outras, mesmo quando é clicada.
    /// </summary>
    public static void PinToDesktop(IntPtr window)
    {
        var desktop = FindWindowW("Progman", null);
        if (desktop == IntPtr.Zero || Pinned.ContainsKey(window)) return;

        SetWindowLongPtr(window, Owner, desktop);
        SetWindowPos(window, Bottom, 0, 0, 0, 0, NoSize | NoMove | NoActivate);

        var previous = GetWindowLongPtr(window, Procedure);
        WindowProcedure keep = (handle, message, wParam, lParam) =>
        {
            if (message == PositionChanging)
            {
                var position = Marshal.PtrToStructure<WindowPosition>(lParam);
                position.Flags |= NoZOrder;
                Marshal.StructureToPtr(position, lParam, false);
            }

            var result = CallWindowProcW(previous, handle, message, wParam, lParam);
            if (message == NonClientDestroy) Pinned.Remove(handle);
            return result;
        };
        Pinned[window] = keep;
        SetWindowLongPtr(window, Procedure, Marshal.GetFunctionPointerForDelegate(keep));
    }

    public static void HideWindow(IntPtr window) => ShowWindow(window, Hide);

    public static void ShowAndFocus(IntPtr window)
    {
        ShowWindow(window, Show);
        if (IsIconic(window)) ShowWindow(window, Restore);
        SetForegroundWindow(window);
    }

    /// <summary>Janelas flutuantes não precisam de botão na barra de tarefas.</summary>
    public static void HideFromTaskbar(IntPtr window)
    {
        var style = (long)GetWindowLongPtr(window, ExtendedStyle);
        // A barra só atualiza o botão quando a janela reaparece.
        ShowWindow(window, Hide);
        SetWindowLongPtr(window, ExtendedStyle, (IntPtr)((style | ToolWindow) & ~AppWindow));
        ShowWindow(window, Show);
    }
}
