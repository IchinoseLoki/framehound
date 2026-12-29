// A self-contained, shareable report. Only numbers and fixed labels enter the
// SVG. Filenames, process names and other CSV fields never appear in exports.
const FrameReport = (() => {
  'use strict';
  const engine = typeof module !== 'undefined' ? require('./engine.js') : Framehound;
  const A='#ff8261', B='#5de1cf', ink='#f5f5f7', muted='#a0aabd';
  function fmt(x, digits=1) { return x.toFixed(digits); }
  const text=(x,y,s,size=16,color=ink,weight=400,anchor='start',spacing=0)=>
    '<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" font-weight="'+weight+
    '" text-anchor="'+anchor+'" letter-spacing="'+spacing+'">'+s+'</text>';
  const line=(x,y,x2,y2,color='#2d3342',dash='')=>
    '<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+color+'" stroke-dasharray="'+(dash||'none')+'"/>';
  const rect=(x,y,w,h,r,color)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>';
  function logo() {
    return '<g transform="translate(40 32)"><path d="M0 0L20 11L37 3L34 19L48 27L43 33L25 34L11 48L5 28Z" fill="'+A+'"/>'+
      '<path d="M7 10L18 17L12 24ZM21 20L32 23L30 26L26 26ZM36 27L47 27L43 32L39 32Z" fill="#11141c"/>'+
      '<path d="M0 0L18 10L5 28Z" fill="#ffb08a"/></g>';
  }
  const duration = r => r.total < 1000 ? Number(r.total.toFixed(3))+' ms' : fmt(r.total/1000)+'s';
  function summary(a,b) {
    if(!b) return 'Run A  /  '+a.n.toLocaleString('en-US')+' frames  /  '+duration(a);
    const difference=(b.low/a.low-1)*100;
    if (Math.abs(difference)<.05) return 'Both runs have the same 1% low to within 0.05%.';
    return 'Run B’s 1% low is '+fmt(Math.abs(difference))+'% '+(difference>0?'higher':'lower')+' than Run A’s.';
  }
  function render(a,b=null,sample=false) {
    if(b && a.fps!==b.fps) throw Error('Use the same target for both runs.');
    const runs=b?[a,b]:[a];
    const end=Math.max(...runs.map(r=>r.total));
    const max=Math.max(2*a.budget,...runs.map(r=>r.times[r.worst]));
    const unit=10**Math.floor(Math.log10(max/4));
    const step=unit*([1,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*unit>=max/4) || 10);
    const top=333, left=98, width=1056, bottom=564, ceiling=step*4;
    const y=ms=>+(bottom-ms/ceiling*(bottom-top)).toFixed(2);
    const x=t=>+(left+t/end*width).toFixed(2);
    let s='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="704" viewBox="0 0 1200 704" role="img" aria-labelledby="title desc">'+
      '<title id="title">Framehound frame time report</title><desc id="desc">'+(sample?'Simulated data. ':'')+summary(a,b)+'</desc>'+
      '<defs><linearGradient id="panel" x2="1" y2=".3"><stop stop-color="#191d28"/><stop offset="1" stop-color="#10131b"/></linearGradient>';
    [A,B].forEach((color,i)=>{s+='<linearGradient id="fill'+i+'" x1="0%" x2="0%" y1="0%" y2="100%"><stop stop-color="'+color+'" stop-opacity=".32"/><stop offset="1" stop-color="'+color+'" stop-opacity=".025"/></linearGradient>';});
    s+='</defs>'+rect(0,0,1200,704,20,'url(#panel)')+'<g font-family="Arial, Liberation Sans, sans-serif">'+logo();
    s+=text(103,69,'Framehound',34,ink,700,'start',-1.4);
    if(sample)s+=rect(339,41,165,32,16,'#382832')+text(421,62,'SIMULATED DATA',13,'#ffb398',700,'middle',1);
    s+=text(1156,51,a.fps+' FPS TARGET',17,ink,700,'end',1)+text(1156,77,fmt(a.budget,2)+' ms per frame',16,muted,400,'end');
    s+=line(40,104,1160,104);
    const labels=['AVG FPS','1% LOW FPS','P99  /  MS','HITCHES'];
    const values=r=>[fmt(r.avg),fmt(r.low),fmt(r.p99,2),r.marks.length.toLocaleString('en-US')];
    const positions=[42,332,622,912];
    positions.forEach((px,i)=>{
      if(i)s+=line(px-24,132,px-24,244);
      s+=text(px,145,labels[i],15,muted,700,'start',1.4);
      runs.forEach((r,j)=>{
        const py=193+j*46,color=[A,B][j],value=values(r)[i];
        s+=rect(px,py-23,27,27,6,j?'#193d3e':'#442d2c')+text(px+13,py-4,j?'B':'A',16,color,700,'middle');
        s+=text(px+40,py,value,value.length>8?27:36,color,700,'start',-.7);
      });
    });
    s+=line(40,265,1160,265);
    s+=text(42,304,'Frame time',21,ink,700)+text(166,304,'ms  /  lower is better',16,muted);
    s+=rect(717,294,21,3,1,A)+text(748,301,'Run A',16,ink,600);
    if(b)s+=rect(818,294,21,3,1,B)+text(849,301,'Run B',16,ink,600);
    s+=line(920,295,950,295,'#b2bacc','5 4')+text(961,301,'Hitch limit · '+fmt(2*a.budget,2)+' ms',16,muted);
    for(let i=0;i<=4;i++){
      s+=line(left,y(i*step),left+width,y(i*step),'#303644');
      s+=text(left-14,y(i*step)+5,Number((step*i).toPrecision(4)),14,muted,400,'end');
    }
    for(let i=0;i<=6;i++){
      const px=x(end*i/6);
      s+=line(px,top,px,bottom,'#252b37');
      const short=end<1000;
      const v=end*i/6/(short?1:1000);
      const tick=Number(v.toFixed(short?3:end<10000?2:1))+(short?' ms':'s');
      s+=text(px,592,tick,15,muted,400,i===0?'start':i===6?'end':'middle');
    }
    const limitY=y(2*a.budget);
    s+=line(left,limitY,left+width,limitY,'#949fb4','6 5');
    runs.forEach((r,j)=>{
      const data=engine.peaks(r,end,width);
      const path='M'+data.map(([at,ms])=>(left+at)+' '+y(ms)).join('L')+'H'+x(r.total);
      s+='<path d="'+path+'V'+bottom+'H'+left+'Z" fill="url(#fill'+j+')"/>';
      s+='<path d="'+path+'" fill="none" stroke="'+[A,B][j]+'" stroke-width="2" stroke-linejoin="round"/>';
      const px=left+Math.floor(r.starts[r.worst]/end*width),py=y(r.times[r.worst]);
      s+='<circle cx="'+px+'" cy="'+py+'" r="5" stroke="#121722" stroke-width="2" fill="'+[A,B][j]+'"/>';
    });
    s+=rect(40,617,1120,61,11,'#212633');
    s+=text(60,655,summary(a,b),18,ink,600);
    const right=b?'A  '+duration(a)+'     /     B  '+duration(b):'Slowest frame  '+fmt(a.times[a.worst],2)+' ms';
    s+=text(1136,655,right,16,muted,500,'end');
    return s+'</g></svg>';
  }
  return {render,summary};
})();
if (typeof module !== 'undefined') module.exports=FrameReport;
