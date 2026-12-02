using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Drawing.Drawing2D;

// Builds every launcher icon, splash mark, favicon and the notification icon from the
// "AHAAR-RIDER Delivery Scooter Icon" artwork: a rounded orange tile on a white page with
// a soft drop shadow.
public static class Gen {
  static int A(int v){return (v>>24)&255;} static int R(int v){return (v>>16)&255;} static int G(int v){return (v>>8)&255;} static int B(int v){return v&255;}
  static int Argb(int a,int r,int g,int b){return (a<<24)|(r<<16)|(g<<8)|b;}

  static Graphics Gfx(Bitmap b){ var g=Graphics.FromImage(b); g.InterpolationMode=InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=PixelOffsetMode.HighQuality; g.SmoothingMode=SmoothingMode.HighQuality; g.CompositingQuality=CompositingQuality.HighQuality; return g; }
  static Bitmap P(Bitmap b){ var o=new Bitmap(b.Width,b.Height,PixelFormat.Format32bppPArgb); using(var g=Graphics.FromImage(o))g.DrawImageUnscaled(b,0,0); return o; }
  static void Save(Bitmap b,string path){ using(var o=new Bitmap(b.Width,b.Height,PixelFormat.Format32bppArgb)){ using(var g=Graphics.FromImage(o)){ g.DrawImageUnscaled(b,0,0);} o.Save(path,ImageFormat.Png);} }
  static void SaveOpaque(Bitmap b,string path){ using(var o=new Bitmap(b.Width,b.Height,PixelFormat.Format24bppRgb)){ using(var g=Graphics.FromImage(o)){ g.Clear(Color.White); g.DrawImageUnscaled(b,0,0);} o.Save(path,ImageFormat.Png);} }
  static Bitmap Scale(Bitmap src,int w,int h){ var c=new Bitmap(w,h,PixelFormat.Format32bppPArgb); using(var g=Gfx(c)){ g.Clear(Color.Transparent); using(var ia=new ImageAttributes()){ ia.SetWrapMode(WrapMode.TileFlipXY); g.DrawImage(src,new Rectangle(0,0,w,h),0,0,src.Width,src.Height,GraphicsUnit.Pixel,ia);} } return c; }
  // `art` centred on a size x size transparent canvas, its longer side = frac*size.
  static Bitmap Place(Bitmap art,int size,double frac){
    var c=new Bitmap(size,size,PixelFormat.Format32bppPArgb); double sc=frac*size/Math.Max(art.Width,art.Height);
    int w=(int)Math.Round(art.Width*sc), h=(int)Math.Round(art.Height*sc);
    using(var s=Scale(art,w,h)) using(var g=Graphics.FromImage(c)){ g.Clear(Color.Transparent); g.DrawImageUnscaled(s,(size-w)/2,(size-h)/2); }
    return c; }

  // Page / shadow pixels: light and connected to the border.
  static bool Page(int v){ return Math.Min(R(v),Math.Min(G(v),B(v)))>188; }

  // The tile cut out of the page: transparent outside its rounded outline, edge eroded a
  // few px (drops the white highlight rim and the shadow halo) and anti-aliased.
  public static Bitmap Tile(Bitmap src){
    int W=src.Width,H=src.Height; var p=Brand.Read(src); var bg=new bool[W*H]; var q=new Queue<int>();
    for(int x=0;x<W;x++){q.Enqueue(x);q.Enqueue((H-1)*W+x);} for(int y=0;y<H;y++){q.Enqueue(y*W);q.Enqueue(y*W+W-1);}
    while(q.Count>0){int i=q.Dequeue(); if(bg[i]||!Page(p[i]))continue; bg[i]=true; int x=i%W,y=i/W;
      if(x>0)q.Enqueue(i-1); if(x<W-1)q.Enqueue(i+1); if(y>0)q.Enqueue(i-W); if(y<H-1)q.Enqueue(i+W);}
    // erode 4px
    var m=new bool[W*H]; for(int i=0;i<W*H;i++)m[i]=!bg[i];
    for(int pass=0;pass<4;pass++){ var n=(bool[])m.Clone(); for(int y=1;y<H-1;y++)for(int x=1;x<W-1;x++){int i=y*W+x; if(m[i]&&(!m[i-1]||!m[i+1]||!m[i-W]||!m[i+W]))n[i]=false;} m=n; }
    // biggest component only (drops stray specks of the shadow)
    int x0=W,y0=H,x1=0,y1=0; for(int y=0;y<H;y++)for(int x=0;x<W;x++) if(m[y*W+x]){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
    // the drop shadow under the tile is light-orange, not page-white, so clamp the
    // bottom to a square built from the left, right and top edges
    y1=y0+(x1-x0); for(int y=y1+1;y<H;y++)for(int x=0;x<W;x++)m[y*W+x]=false;
    // alpha = 5x5 box blur of the mask
    var o=new int[W*H];
    for(int y=0;y<H;y++)for(int x=0;x<W;x++){ int s=0,c=0; for(int dy=-2;dy<=2;dy++)for(int dx=-2;dx<=2;dx++){int xx=x+dx,yy=y+dy; if(xx<0||yy<0||xx>=W||yy>=H)continue; c++; if(m[yy*W+xx])s++;}
      int a=(int)Math.Round(255.0*s/c); if(!m[y*W+x]) a=a/2; // keep the outside fringe thin
      int v=p[y*W+x]; o[y*W+x]=a==0?0:Argb(a,R(v),G(v),B(v)); }
    var full=Brand.Make(o,W,H);
    // square crop centred on the tile
    int side=Math.Max(x1-x0,y1-y0)+1; int cx=(x0+x1)/2, cy=(y0+y1)/2;
    var crop=new Rectangle(cx-side/2,cy-side/2,side,side);
    return full.Clone(crop,PixelFormat.Format32bppArgb);
  }

  // Fill every not-fully-opaque pixel with the colour of the nearest opaque pixels, so the
  // rounded tile becomes a full-bleed square (Play, iOS and launchers apply their own mask).
  public static Bitmap Bleed(Bitmap tile){
    int w=tile.Width,h=tile.Height; var p=Brand.Read(tile); var done=new bool[w*h]; var col=new int[w*h];
    for(int i=0;i<w*h;i++){ if(A(p[i])>=250){done[i]=true; col[i]=p[i]|unchecked((int)0xFF000000);} }
    bool any=true; while(any){ any=false; var nd=(bool[])done.Clone(); var nc=(int[])col.Clone();
      for(int y=0;y<h;y++)for(int x=0;x<w;x++){int i=y*w+x; if(done[i])continue; int r=0,g=0,b=0,c=0;
        for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int xx=x+dx,yy=y+dy; if(xx<0||yy<0||xx>=w||yy>=h)continue; int j=yy*w+xx; if(!done[j])continue; r+=R(col[j]);g+=G(col[j]);b+=B(col[j]);c++;}
        if(c>0){ nd[i]=true; nc[i]=Argb(255,r/c,g/c,b/c); any=true; } }
      done=nd; col=nc; }
    // blend the original semi-transparent fringe over the filled colour
    var o=new int[w*h]; for(int i=0;i<w*h;i++){ int a=A(p[i]); if(a>=250){o[i]=col[i];continue;} double t=a/255.0;
      o[i]=Argb(255,(int)(R(p[i])*t+R(col[i])*(1-t)),(int)(G(p[i])*t+G(col[i])*(1-t)),(int)(B(p[i])*t+B(col[i])*(1-t))); }
    return Brand.Make(o,w,h);
  }

  // Opaque square of `size`: the full-bleed tile at frac*size in the middle, the rest
  // filled from its edges and blurred, so it reads as one continuous orange field.
  static Bitmap Extend(Bitmap bleed,int size,double frac){
    var placed=Place(P(bleed),size,frac); var b=Bleed(new Bitmap(placed));
    int w=size; var p=Brand.Read(b); var inner=Brand.Read(new Bitmap(placed)); var o=(int[])p.Clone();
    const int K=96; // blur only outside the tile, fading in towards it
    var rows=new int[w*w*3];
    for(int y=0;y<w;y++){ long r=0,g=0,bb=0; for(int x=-K;x<=K;x++){int v=p[y*w+Math.Max(0,Math.Min(w-1,x))]; r+=R(v);g+=G(v);bb+=B(v);}
      for(int x=0;x<w;x++){ int i=(y*w+x)*3; rows[i]=(int)(r/(2*K+1)); rows[i+1]=(int)(g/(2*K+1)); rows[i+2]=(int)(bb/(2*K+1));
        int a=p[y*w+Math.Max(0,Math.Min(w-1,x-K))], c=p[y*w+Math.Max(0,Math.Min(w-1,x+K+1))]; r+=R(c)-R(a); g+=G(c)-G(a); bb+=B(c)-B(a);} }
    for(int x=0;x<w;x++){ long r=0,g=0,bb=0; for(int y=-K;y<=K;y++){int i=(Math.Max(0,Math.Min(w-1,y))*w+x)*3; r+=rows[i];g+=rows[i+1];bb+=rows[i+2];}
      for(int y=0;y<w;y++){ int idx=y*w+x; int ai=A(inner[idx]);
        if(ai<255){ double t=ai/255.0; int br=(int)(r/(2*K+1)),bgc=(int)(g/(2*K+1)),bbb=(int)(bb/(2*K+1)); int v=p[idx];
          o[idx]=Argb(255,(int)(R(v)*t+br*(1-t)),(int)(G(v)*t+bgc*(1-t)),(int)(B(v)*t+bbb*(1-t))); }
        int ia=(Math.Max(0,Math.Min(w-1,y-K))*w+x)*3, ic=(Math.Max(0,Math.Min(w-1,y+K+1))*w+x)*3; r+=rows[ic]-rows[ia]; g+=rows[ic+1]-rows[ia+1]; bb+=rows[ic+2]-rows[ia+2]; } }
    return Brand.Make(o,w,w);
  }

  // Android small notification icon: Android draws it from alpha only, so take the white
  // "A + fork" logo printed on the delivery box and render it as a white silhouette.
  static Bitmap NotifMark(Bitmap src,Rectangle box){
    int W=src.Width; var p=Brand.Read(src); int w=box.Width,h=box.Height; var o=new int[w*h]; int x0=w,y0=h,x1=0,y1=0;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){ int v=p[(y+box.Y)*W+x+box.X]; int mn=Math.Min(R(v),Math.Min(G(v),B(v)));
      int a=(int)Math.Round(Math.Max(0,Math.Min(1,(mn-120)/90.0))*255); o[y*w+x]=Argb(a,255,255,255);
      if(a>100){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }
    // keep the logo, drop specks of box highlight: zero every component < 10% of the largest
    { var lab=new int[w*h]; var sizes=new List<int>{0}; var st=new Stack<int>();
      for(int s0=0;s0<w*h;s0++){ if(lab[s0]!=0||A(o[s0])<=40)continue; int id=sizes.Count, n=0; lab[s0]=id; st.Push(s0);
        while(st.Count>0){int i=st.Pop(); n++; int x=i%w,y=i/w; foreach(int j in new[]{x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1}){ if(j<0||lab[j]!=0||A(o[j])<=40)continue; lab[j]=id; st.Push(j);} }
        sizes.Add(n); }
      int big=0; foreach(int n in sizes) big=Math.Max(big,n);
      x0=w;y0=h;x1=0;y1=0;
      for(int i=0;i<w*h;i++){ if(lab[i]==0||sizes[lab[i]]<big/10){ o[i]=0; continue; } int x=i%w,y=i/w; if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }
    var sil=Brand.Make(o,w,h).Clone(Rectangle.FromLTRB(x0,y0,x1+1,y1+1),PixelFormat.Format32bppArgb);
    return sil;
  }

  public static string Run(string srcPath,string outDir){
    var s=new Bitmap(srcPath); var src=new Bitmap(s.Width,s.Height,PixelFormat.Format32bppArgb); using(var g=Graphics.FromImage(src))g.DrawImageUnscaled(s,0,0);
    var tile=Tile(src); var tileP=P(tile); var bleed=Bleed(tile); var bleedP=P(bleed);

    // masters
    Save(tileP, outDir+"/brand/rider-mark.png");                 // rounded tile, transparent corners
    // iOS + generic icon (1024, opaque, full-bleed; the OS rounds it)
    SaveOpaque(Scale(bleedP,1024,1024), outDir+"/icon.png");
    // Play Store listing icon 512 (32-bit PNG, full-bleed) and a 192 for web/PWA
    SaveOpaque(Scale(bleedP,512,512), outDir+"/brand/icon-512.png");
    SaveOpaque(Scale(bleedP,192,192), outDir+"/brand/icon-192.png");
    // Android adaptive foreground: 108dp canvas, launchers show the middle 72dp through
    // their mask and keep 66dp safe. The tile sits at 60% (~65dp) so the wordmark and
    // the rider stay inside even a circular mask; the rest continues the orange field.
    SaveOpaque(Extend(bleed,1024,0.60), outDir+"/brand/adaptive-foreground.png");
    // Splash: transparent 1024, rounded tile at 52% so it stays inside Android 12's
    // circular splash-icon mask (content must fit a circle of 2/3 the icon box).
    Save(Place(tileP,1024,0.52), outDir+"/brand/splash-mark.png");
    // Web favicon
    SaveOpaque(Scale(bleedP,48,48), outDir+"/favicon.png");
    // Notification small icon (96x96 = xxxhdpi 24dp), white logo on transparent
    var mark=NotifMark(src,Rectangle.FromLTRB(290,280,460,440));
    Save(Place(P(mark),96,0.88), outDir+"/notification-icon.png");
    return string.Format("tile {0}x{1}, notif mark {2}x{3}", tile.Width, tile.Height, mark.Width, mark.Height);
  }
}
