using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WidgetWindowProbe {
 public delegate bool Callback(IntPtr h, IntPtr p);
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
 [DllImport("user32.dll")] public static extern bool EnumWindows(Callback cb,IntPtr p);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 public static string[] Find(uint pid) {
  var list=new List<string>();
  EnumWindows((h,p)=>{uint id;GetWindowThreadProcessId(h,out id); if(id!=pid || !IsWindowVisible(h))return true;
   var s=new StringBuilder(256);GetWindowText(h,s,256);Rect r;GetWindowRect(h,out r);
   list.Add(h+" "+s+" "+r.Left+","+r.Top+","+r.Right+","+r.Bottom);return true;},IntPtr.Zero);return list.ToArray();
 }
}
