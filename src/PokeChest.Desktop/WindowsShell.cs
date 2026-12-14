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
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);

    private const int Owner = -8, Procedure = -4, Style = -16, ShowWithoutActivating = 4;
    private const long MinimizeBox = 0x20000, Minimize = 0xF020;
    private const uint SystemCommand = 0x0112, Sized = 0x0005;
    private static readonly IntPtr Minimized = 1;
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
    private static readonly Dictionary<IntPtr, WindowProcedure> Floating = [];

    /// <summary>
    /// Prepara uma janela flutuante: sem botão na barra de tarefas e nunca minimizada (minimizada, ela
    /// viraria uma faixinha solta no canto da tela). Com <paramref name="onDesktop"/>, fica presa à área
    /// de trabalho: pertence ao desktop e não sobe na frente das outras, mesmo quando é clicada.
    /// </summary>
    public static void Float(IntPtr window, bool onDesktop)
    {
        if (Floating.ContainsKey(window)) return;
        HideFromTaskbar(window);
        // Sem o botão de minimizar, o "mostrar área de trabalho" do Windows deixa a janela em paz.
        SetWindowLongPtr(window, Style, (IntPtr)((long)GetWindowLongPtr(window, Style) & ~MinimizeBox));

        var desktop = onDesktop ? FindWindowW("Progman", null) : IntPtr.Zero;
        if (desktop != IntPtr.Zero)
        {
            SetWindowLongPtr(window, Owner, desktop);
            SetWindowPos(window, Bottom, 0, 0, 0, 0, NoSize | NoMove | NoActivate);
        }

        var previous = GetWindowLongPtr(window, Procedure);
        WindowProcedure keep = (handle, message, wParam, lParam) =>
        {
            if (message == SystemCommand && (wParam.ToInt64() & 0xFFF0) == Minimize) return IntPtr.Zero;

            if (message == PositionChanging && desktop != IntPtr.Zero)
            {
                var position = Marshal.PtrToStructure<WindowPosition>(lParam);
                position.Flags |= NoZOrder;
                Marshal.StructureToPtr(position, lParam, false);
            }

            var result = CallWindowProcW(previous, handle, message, wParam, lParam);
            // Minimizada por outro caminho: volta, sem roubar o foco.
            if (message == Sized && wParam == Minimized) ShowWindowAsync(handle, ShowWithoutActivating);
            if (message == NonClientDestroy) Floating.Remove(handle);
            return result;
        };
        Floating[window] = keep;
        SetWindowLongPtr(window, Procedure, Marshal.GetFunctionPointerForDelegate(keep));
    }

    /// <summary>A barra de tarefas só atualiza o botão quando a janela reaparece.</summary>
    private static void HideFromTaskbar(IntPtr window)
    {
        var style = (long)GetWindowLongPtr(window, ExtendedStyle);
        ShowWindow(window, Hide);
        SetWindowLongPtr(window, ExtendedStyle, (IntPtr)((style | ToolWindow) & ~AppWindow));
        ShowWindow(window, Show);
    }

    public static void HideWindow(IntPtr window) => ShowWindow(window, Hide);

    /// <summary>
    /// Move sem ativar. O MoveTo do Photino não passa SWP_NOACTIVATE: movida a cada tique, a janela
    /// roubava a ativação da principal, e um select aberto lá fechava na hora.
    /// </summary>
    public static void MoveQuietly(IntPtr window, int x, int y) =>
        SetWindowPos(window, IntPtr.Zero, x, y, 0, 0, NoSize | NoZOrder | NoActivate);

    public static void ShowAndFocus(IntPtr window)
    {
        ShowWindow(window, Show);
        if (IsIconic(window)) ShowWindow(window, Restore);
        SetForegroundWindow(window);
    }
}
