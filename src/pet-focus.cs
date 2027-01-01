using System;
using System.Runtime.InteropServices;
class PetFocus {
 [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int attr,out int value,int size);
 [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")] static extern int Frame(IntPtr h,int attr,out Rect value,int size);
 delegate bool Visit(IntPtr h,IntPtr param);
 [DllImport("user32.dll")] static extern bool EnumWindows(Visit callback,IntPtr param);
 [StructLayout(LayoutKind.Sequential)] struct Rect {public int l,t,r,b;}
 static IntPtr target;
 static uint owner;
 static bool Bounds(IntPtr h,out Rect r){
  r=new Rect();int cloak;
  if(h==IntPtr.Zero||!IsWindowVisible(h)||IsIconic(h))return false;
  if(DwmGetWindowAttribute(h,14,out cloak,4)==0&&cloak!=0)return false;
  return (Frame(h,9,out r,16)==0||GetWindowRect(h,out r))&&r.r-r.l>=140&&r.b-r.t>=90;
 }
 static void Main(){
  try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){SetProcessDPIAware();}
  string line;
  while((line=Console.ReadLine())!=null){
   if(line=="check"){
    int state;
    Console.WriteLine(SHQueryUserNotificationState(out state)==0 && (state==2||state==3||state==4) ? "1":"0");
    continue;
   }
   string[] p=line.Split(' ');
   if(p.Length==6){
    int x=int.Parse(p[2]),y=int.Parse(p[3]),tol=int.Parse(p[4]);IntPtr self=new IntPtr(long.Parse(p[5]));
    target=IntPtr.Zero;
    EnumWindows(delegate(IntPtr h,IntPtr unused){
     Rect a;uint pid;GetWindowThreadProcessId(h,out pid);
     if(h==self||!Bounds(h,out a)||x<a.l||x>=a.r)return true;
     if(Math.Abs((long)a.t-y)<=tol){target=h;owner=pid;return false;}
     return y<a.t||y>a.b;
    },IntPtr.Zero);
   }
   Rect b;uint current;GetWindowThreadProcessId(target,out current);
   Console.WriteLine(current==owner&&Bounds(target,out b)?p[1]+" "+b.l+" "+b.t+" "+b.r+" "+b.b:p[1]+" none");
  }
 }
}
