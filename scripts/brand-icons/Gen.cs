using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Drawing.Drawing2D; using System.Runtime.InteropServices;
public static class Gen {
  static int BG = unchecked((int)0xFF212026);      // charcoal field of the source artwork (removed)
  static int FIELD = unchecked((int)0xFFFFF1E6);   // brand.50 cream behind the icon / splash
  static int R(int v){return (v>>16)&255;} static int G(int v){return (v>>8)&255;} static int B(int v){return v&255;}
  static Bitmap Canvas(int w,int h){ var b=new Bitmap(w,h,PixelFormat.Format32bppPArgb); return b; }
  static Graphics Gfx(Bitmap b){ var g=Graphics.FromImage(b); g.InterpolationMode=InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=PixelOffsetMode.HighQuality; g.SmoothingMode=SmoothingMode.HighQuality; g.CompositingQuality=CompositingQuality.HighQuality; return g; }
  static void Draw(Graphics g, Bitmap src, RectangleF dst){ using(var ia=new ImageAttributes()){ ia.SetWrapMode(WrapMode.TileFlipXY); g.DrawImage(src, new Rectangle((int)Math.Round(dst.X),(int)Math.Round(dst.Y),(int)Math.Round(dst.Width),(int)Math.Round(dst.Height)),0,0,src.Width,src.Height,GraphicsUnit.Pixel,ia);} }
  static void Save(Bitmap b,string path){ using(var o=new Bitmap(b.Width,b.Height,PixelFormat.Format32bppArgb)){ using(var g=Graphics.FromImage(o)){ g.DrawImageUnscaled(b,0,0);} o.Save(path,ImageFormat.Png);} }

  // Cut the artwork out of the flat dark background: flood-fill background from the border,
  // give anti-aliased edge pixels partial alpha and un-mix the background colour out of them.
  // knockText: in the pill zone, drop near-white pixels (the RIDER lettering) for the monochrome layer.
  public static Bitmap Extract(Bitmap srcBmp, Rectangle crop, bool mono){
    int w=crop.Width,h=crop.Height; var full=Brand.Read(srcBmp); int W=srcBmp.Width;
    var p=new int[w*h]; for(int y=0;y<h;y++)for(int x=0;x<w;x++)p[y*w+x]=full[(y+crop.Y)*W+x+crop.X];
    const int T=46; var seen=new bool[w*h]; var q=new Queue<int>();
    for(int x=0;x<w;x++){q.Enqueue(x);q.Enqueue((h-1)*w+x);} for(int y=0;y<h;y++){q.Enqueue(y*w);q.Enqueue(y*w+w-1);}
    while(q.Count>0){int i=q.Dequeue(); if(seen[i])continue; if(Brand.Dist(p[i],BG)>=T)continue; seen[i]=true; int x=i%w,y=i/w;
      if(x>0)q.Enqueue(i-1); if(x<w-1)q.Enqueue(i+1); if(y>0)q.Enqueue(i-w); if(y<h-1)q.Enqueue(i+w);}
    // Edge band: pixels within 5px of the background that the fill did not reach still carry
    // a dark outline baked into the artwork; alpha from brightness drops it so no halo shows on light fields.
    var near=new int[w*h]; for(int i=0;i<w*h;i++)near[i]=seen[i]?0:99;
    for(int pass=0;pass<5;pass++){ var nn=(int[])near.Clone(); for(int y=0;y<h;y++)for(int x=0;x<w;x++){int i=y*w+x; if(near[i]==0)continue; int m=near[i];
      if(x>0)m=Math.Min(m,near[i-1]+1); if(x<w-1)m=Math.Min(m,near[i+1]+1); if(y>0)m=Math.Min(m,near[i-w]+1); if(y<h-1)m=Math.Min(m,near[i+w]+1); nn[i]=m;} near=nn; }
    // Enclosed background pockets (e.g. the gap between fork and bike) are not reached from the
    // border; treat any large charcoal component as background too. Small ones (tyres) stay.
    { var lab=new bool[w*h]; var st=new Stack<int>(); var comp=new List<int>();
      for(int s0=0;s0<w*h;s0++){ if(seen[s0]||lab[s0]||Brand.Dist(p[s0],BG)>=T)continue; comp.Clear(); st.Push(s0); lab[s0]=true;
        while(st.Count>0){int i=st.Pop(); comp.Add(i); int x=i%w,y=i/w; foreach(int j in new[]{x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1}){ if(j<0||lab[j]||seen[j]||Brand.Dist(p[j],BG)>=T)continue; lab[j]=true; st.Push(j);} }
        if(comp.Count>1500) foreach(int i in comp) seen[i]=true; } }
    var o=new int[w*h];
    // pill zone (RIDER badge) = bottom ~15% of the art
    int pillTop=(int)(h*0.84);
    for(int i=0;i<w*h;i++){ int v=p[i]; double a= seen[i]? Math.Max(0,Math.Min(1,(Brand.Dist(v,BG)-5)/(double)(T-5)))
                : near[i]<=5? Math.Max(0,Math.Min(1,(Math.Max(R(v),Math.Max(G(v),B(v)))-45)/150.0)) : 1.0;
      if(a<=0){o[i]=0;continue;}
      double r=(R(v)-(1-a)*R(BG))/a, gg=(G(v)-(1-a)*G(BG))/a, bb=(B(v)-(1-a)*B(BG))/a;
      int ri=Clamp(r),gi=Clamp(gg),bi=Clamp(bb);
      if(mono){ int y=i/w; double alpha=a;
        if(y>=pillTop){ int mn=Math.Min(ri,Math.Min(gi,bi)); // white letters have high blue; orange pill has low blue
          double t=Math.Max(0,Math.Min(1,(mn-120)/80.0)); alpha=a*(1-t); }
        int A=(int)Math.Round(alpha*255); o[i]=(A<<24)|0xFFFFFF; }
      else { int A=(int)Math.Round(a*255); o[i]=(A<<24)|(ri<<16)|(gi<<8)|bi; } }
    return Brand.Make(o,w,h);
  }
  static int Clamp(double d){return d<0?0:d>255?255:(int)Math.Round(d);}

  // Place `art` centred in a size x size canvas with its height = frac*size.
  static Bitmap Place(Bitmap art,int size,double frac,bool fillBg,double dy){
    var c=Canvas(size,size); using(var g=Gfx(c)){ if(fillBg) g.Clear(Color.FromArgb(FIELD)); else g.Clear(Color.Transparent);
      double ah=frac*size, aw=ah*art.Width/art.Height; Draw(g,art,new RectangleF((float)((size-aw)/2),(float)((size-ah)/2+dy*size),(float)aw,(float)ah)); }
    return c; }

  // The source badge (measured on the 2048 artwork) reads "RIDER": outer capsule 486,1571-1562,1800 with a
  // ~18px peach rim, flat #FF6801 fill. Refill the inside and set new wordmark text in cream.
  static void RewritePill(Bitmap full,string text){
    using(var g=Graphics.FromImage(full)){ g.SmoothingMode=SmoothingMode.AntiAlias; g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; g.PixelOffsetMode=PixelOffsetMode.HighQuality;
      var inner=RectangleF.FromLTRB(505,1590,1543,1782);
      using(var cap=Capsule(inner)) using(var br=new SolidBrush(Color.FromArgb(255,104,1))) g.FillPath(br,cap);
      using(var ff=new FontFamily("Segoe UI")) using(var path=new GraphicsPath()){
        path.AddString(text,ff,(int)FontStyle.Bold,100f,new PointF(0,0),StringFormat.GenericTypographic);
        var bb=path.GetBounds(); float sc=Math.Min(inner.Width*0.84f/bb.Width, inner.Height*0.50f/bb.Height);
        using(var m=new Matrix()){ m.Translate(inner.X+inner.Width/2, inner.Y+inner.Height/2); m.Scale(sc,sc); m.Translate(-(bb.X+bb.Width/2),-(bb.Y+bb.Height/2)); path.Transform(m); }
        using(var tb=new SolidBrush(Color.FromArgb(255,242,228))) g.FillPath(tb,path); } } }
  static GraphicsPath Capsule(RectangleF r){ var p=new GraphicsPath(); float d=r.Height; p.AddArc(r.X,r.Y,d,d,90,180); p.AddArc(r.Right-d,r.Y,d,d,270,180); p.CloseFigure(); return p; }

  public static string Run(string src,string outDir){
    var s=new Bitmap(src); var full=new Bitmap(s.Width,s.Height,PixelFormat.Format32bppArgb); using(var g=Graphics.FromImage(full))g.DrawImageUnscaled(s,0,0);
    // artwork bounds measured on the 2048 source: 448,442 - 1576,1814 ; pad a little for glow/sparks
    RewritePill(full, "AHAAR-RIDER");
    var crop=Rectangle.FromLTRB(448-24,442-24,1576+25,1814+25);
    var art=Extract(full,crop,false); var mono=Extract(full,crop,true);
    var artP=new Bitmap(art.Width,art.Height,PixelFormat.Format32bppPArgb); using(var g=Graphics.FromImage(artP))g.DrawImageUnscaled(art,0,0);
    var monoP=new Bitmap(mono.Width,mono.Height,PixelFormat.Format32bppPArgb); using(var g=Graphics.FromImage(monoP))g.DrawImageUnscaled(mono,0,0);
    // full-res transparent master + opaque master
    Save(artP, outDir+"/brand/rider-mark.png");
    Save(Place(artP,2048,0.70,true,0), outDir+"/brand/rider-icon-2048.png");
    // iOS / store icon: opaque, square, art centred at ~70% height
    Save(Place(artP,1024,0.70,true,0), outDir+"/icon.png");
    // Android adaptive: 1024 layers, art inside the 66dp/108dp safe circle
    Save(Place(artP,1024,0.50,false,0), outDir+"/brand/adaptive-foreground.png");
    Save(Place(monoP,1024,0.50,false,0), outDir+"/brand/adaptive-monochrome.png");
    // Splash: transparent 1024, art kept inside Android 12's circular icon mask
    Save(Place(artP,1024,0.52,false,0), outDir+"/brand/splash-mark.png");
    var topRect=new Rectangle(0,0,artP.Width,(int)(artP.Height*0.775));
    var artTop=artP.Clone(topRect,PixelFormat.Format32bppPArgb); var monoTop=monoP.Clone(topRect,PixelFormat.Format32bppPArgb);
    // Web favicon 48 (art large so it reads at tab size), plus 192/512 for PWA/home screen
    Save(Place(artTop,48,0.84,true,0), outDir+"/favicon.png");
    Save(Place(artP,192,0.74,true,0), outDir+"/brand/icon-192.png");
    Save(Place(artP,512,0.74,true,0), outDir+"/brand/icon-512.png");
    // Android notification small icon: built from logo.png by Notif()
    return string.Format("art {0}x{1}", art.Width, art.Height);
  }
}
public static class Notif {
  // logo.png (1024, opaque green tile) -> white silhouette of rider + scooter + box on transparent, 96x96.
  // Android renders small notification icons from alpha only. The wordmark is left out (unreadable at 24dp).
  public static string Run(string logo,string outPath){
    var s=new Bitmap(logo); var src=new Bitmap(s.Width,s.Height,PixelFormat.Format32bppArgb); using(var g=Graphics.FromImage(src))g.DrawImageUnscaled(s,0,0);
    int W=src.Width,H=src.Height; var p=Brand.Read(src);
    var crop=Rectangle.FromLTRB((int)(W*0.10),(int)(H*0.17),(int)(W*0.90),(int)(H*0.665));
    int w=crop.Width,h=crop.Height; var o=new int[w*h]; int x0=w,y0=h,x1=0,y1=0;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){ int v=p[(y+crop.Y)*W+x+crop.X]; int r=(v>>16)&255,gg=(v>>8)&255,b=v&255;
      // greenness of the tile: 1 on the green field, 0 on white/orange artwork
      double green=Math.Max(0,Math.Min(1,(gg-Math.Max(r,b)-20)/50.0)); int A=(int)Math.Round((1-green)*255);
      o[y*w+x]=(A<<24)|0xFFFFFF; if(A>40){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }
    var sil=Brand.Make(o,w,h).Clone(Rectangle.FromLTRB(x0,y0,x1+1,y1+1),PixelFormat.Format32bppPArgb);
    var c=new Bitmap(96,96,PixelFormat.Format32bppPArgb);
    using(var g=Graphics.FromImage(c)){ g.InterpolationMode=InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=PixelOffsetMode.HighQuality; g.Clear(Color.Transparent);
      double sc=Math.Min(88.0/sil.Width,88.0/sil.Height); int dw=(int)Math.Round(sil.Width*sc), dh=(int)Math.Round(sil.Height*sc); g.DrawImage(sil,(96-dw)/2,(96-dh)/2,dw,dh); }
    using(var o2=new Bitmap(96,96,PixelFormat.Format32bppArgb)){ using(var g=Graphics.FromImage(o2))g.DrawImageUnscaled(c,0,0); o2.Save(outPath,ImageFormat.Png);} 
    return string.Format("notification from {0}x{1} silhouette",sil.Width,sil.Height);
  }
}
