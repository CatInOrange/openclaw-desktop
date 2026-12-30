using System;
using System.Runtime.InteropServices;
class PetFocus {
 [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
 static void Main(){
  while(Console.ReadLine()!=null){
   int state;
   Console.WriteLine(SHQueryUserNotificationState(out state)==0 && (state==2||state==3||state==4) ? "1":"0");
  }
 }
}
