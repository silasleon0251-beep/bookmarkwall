using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WidgetWindowProbe {
 public delegate bool Callback(IntPtr h, IntPtr p);
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
 [DllImport("user32.dll")] public static extern bool EnumWindows(Callback cb,IntPtr p);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent,Callback cb,IntPtr p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,StringBuilder text);
 [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageW")] private static extern IntPtr SendText(IntPtr h,int msg,IntPtr w,string text);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
 public static string ReadText(IntPtr h) { var s=new StringBuilder(256);SendMessage(h,0x000D,new IntPtr(256),s);return s.ToString(); }
 public static void SetText(IntPtr h,string text) { SendText(h,0x000C,IntPtr.Zero,text); }
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 public static IntPtr FindChildWithClass(IntPtr parent,string prefix) {
  IntPtr found=IntPtr.Zero;
  EnumChildWindows(parent,(h,p)=>{
   var s=new StringBuilder(256);GetClassName(h,s,256);
   if(s.ToString().StartsWith(prefix,StringComparison.OrdinalIgnoreCase)){found=h;return false;}return true;
  },IntPtr.Zero);
  return found;
 }
 public static IntPtr FindChildWithText(IntPtr parent,string text) {
  IntPtr found=IntPtr.Zero;
  EnumChildWindows(parent,(h,p)=>{
   var s=new StringBuilder(256);SendMessage(h,0x000D,new IntPtr(256),s);
   if(s.ToString()==text){found=h;return false;}return true;
  },IntPtr.Zero);
  return found;
 }
 public static string[] Find(uint pid) {
  var list=new List<string>();
  EnumWindows((h,p)=>{uint id;GetWindowThreadProcessId(h,out id); if(id!=pid || !IsWindowVisible(h))return true;
   var s=new StringBuilder(256);GetWindowText(h,s,256);Rect r;GetWindowRect(h,out r);
   list.Add(h+" "+s+" "+r.Left+","+r.Top+","+r.Right+","+r.Bottom);return true;},IntPtr.Zero);return list.ToArray();
 }
}
