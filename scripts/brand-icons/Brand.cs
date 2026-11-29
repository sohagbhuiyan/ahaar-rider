using System; using System.Drawing; using System.Drawing.Imaging; using System.Drawing.Drawing2D; using System.Runtime.InteropServices;
public static class Brand {
  public static int[] Read(Bitmap b){ var r=new Rectangle(0,0,b.Width,b.Height); var d=b.LockBits(r,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb); var a=new int[b.Width*b.Height]; Marshal.Copy(d.Scan0,a,0,a.Length); b.UnlockBits(d); return a; }
  public static Bitmap Make(int[] px,int w,int h){ var b=new Bitmap(w,h,PixelFormat.Format32bppArgb); var d=b.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb); Marshal.Copy(px,0,d.Scan0,px.Length); b.UnlockBits(d); return b; }
  public static string Stats(string path){
    var b=new Bitmap(path); int w=b.Width,h=b.Height; var p=Read(b);
    var s=new System.Text.StringBuilder();
    foreach(var c in new int[][]{new[]{10,10},new[]{w-30,10},new[]{10,h-30},new[]{w-30,h-30},new[]{w/2,20},new[]{20,h/2}}){ long R=0,G=0,B=0; for(int y=c[1];y<c[1]+20;y++)for(int x=c[0];x<c[0]+20;x++){int v=p[y*w+x];R+=(v>>16)&255;G+=(v>>8)&255;B+=v&255;} s.AppendFormat("{0},{1}: {2} {3} {4}\n",c[0],c[1],R/400,G/400,B/400); }
    int bg=p[10*w+10]; int x0=w,y0=h,x1=0,y1=0;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){ if(Dist(p[y*w+x],bg)>40){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }
    s.AppendFormat("bbox {0},{1} - {2},{3}\n",x0,y0,x1,y1); return s.ToString();
  }
  public static int Dist(int a,int b){ return Math.Max(Math.Abs(((a>>16)&255)-((b>>16)&255)),Math.Max(Math.Abs(((a>>8)&255)-((b>>8)&255)),Math.Abs((a&255)-(b&255)))); }
}
