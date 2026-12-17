// Moteur de planification des stations Trimble X9 (champ de vision, couverture, proposition, cheminement)
{

// ---------- géométrie partagée (main + worker) ----------
const CORE=function(){
 function mkGrid(seg,cs){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(let i=0;i<seg.length;i+=4){x0=Math.min(x0,seg[i],seg[i+2]);y0=Math.min(y0,seg[i+1],seg[i+3]);x1=Math.max(x1,seg[i],seg[i+2]);y1=Math.max(y1,seg[i+1],seg[i+3])}
  if(x0>x1){x0=y0=0;x1=y1=1}
  x0-=1;y0-=1;x1+=1;y1+=1;
  const nx=Math.ceil((x1-x0)/cs)+1,ny=Math.ceil((y1-y0)/cs)+1,tmp=new Array(nx*ny);
  const G={x0,y0,cs,nx,ny,seg,cells:tmp,stamp:new Uint32Array(seg.length/4),q:1};
  for(let i=0;i<seg.length;i+=4){const id=i/4;trav(G,seg[i],seg[i+1],seg[i+2],seg[i+3],c=>{(tmp[c]||(tmp[c]=[])).push(id)})}
  return G}
 function trav(G,x1,y1,x2,y2,cb){
  const cs=G.cs,gx=(x1-G.x0)/cs,gy=(y1-G.y0)/cs,ex=(x2-G.x0)/cs,ey=(y2-G.y0)/cs;
  let cx=Math.floor(gx),cy=Math.floor(gy);const tx=Math.floor(ex),ty=Math.floor(ey),dx=ex-gx,dy=ey-gy,sx=dx>0?1:-1,sy=dy>0?1:-1;
  const tdx=dx?Math.abs(1/dx):Infinity,tdy=dy?Math.abs(1/dy):Infinity;
  let tmx=dx?(dx>0?cx+1-gx:gx-cx)*tdx:Infinity,tmy=dy?(dy>0?cy+1-gy:gy-cy)*tdy:Infinity;
  let n=Math.abs(tx-cx)+Math.abs(ty-cy)+1;
  while(n-->0){
   if(cx>=0&&cy>=0&&cx<G.nx&&cy<G.ny&&cb(cy*G.nx+cx,Math.min(tmx,tmy,1)))return true;
   if(tmx<tmy){tmx+=tdx;cx+=sx}else{tmy+=tdy;cy+=sy}
  }
  return false}
 // intersection segment AB / CD : renvoie t sur AB ou -1
 function inter(ax,ay,bx,by,cx,cy,dx,dy){
  const rx=bx-ax,ry=by-ay,sx=dx-cx,sy=dy-cy,den=rx*sy-ry*sx;if(Math.abs(den)<1e-12)return -1;
  const t=((cx-ax)*sy-(cy-ay)*sx)/den,u=((cx-ax)*ry-(cy-ay)*rx)/den;
  return(t>1e-6&&t<1-1e-6&&u>=-1e-9&&u<=1+1e-9)?t:-1}
 function blocked(G,ax,ay,bx,by){
  const q=++G.q,s=G.seg,st=G.stamp,cells=G.cells;
  return trav(G,ax,ay,bx,by,c=>{const L=cells[c];if(!L)return false;for(let k=0;k<L.length;k++){const id=L[k];if(st[id]===q)continue;st[id]=q;const i=id*4;if(inter(ax,ay,bx,by,s[i],s[i+1],s[i+2],s[i+3])>=0)return true}return false})}
 function ray(G,ax,ay,dx,dy,R){ // distance au premier obstacle (ou R)
  const bx=ax+dx*R,by=ay+dy*R,q=++G.q,s=G.seg,st=G.stamp,cells=G.cells;let best=1;
  trav(G,ax,ay,bx,by,(c,te)=>{const L=cells[c];if(L)for(let k=0;k<L.length;k++){const id=L[k];if(st[id]===q)continue;st[id]=q;const i=id*4,t=inter(ax,ay,bx,by,s[i],s[i+1],s[i+2],s[i+3]);if(t>=0&&t<best)best=t}return best<=te});
  return best*R}
 // index des faces par cellule
 function mkFaceGrid(F,cs){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const n=F.length/4;
  for(let i=0;i<F.length;i+=4){x0=Math.min(x0,F[i]);y0=Math.min(y0,F[i+1]);x1=Math.max(x1,F[i]);y1=Math.max(y1,F[i+1])}
  if(!n){x0=y0=0;x1=y1=1}
  const nx=Math.ceil((x1-x0)/cs)+1,ny=Math.ceil((y1-y0)/cs)+1,cells=new Array(nx*ny);
  for(let f=0;f<n;f++){const c=Math.floor((F[f*4+1]-y0)/cs)*nx+Math.floor((F[f*4]-x0)/cs);(cells[c]||(cells[c]=[])).push(f)}
  return{x0,y0,cs,nx,ny,cells}}
 // faces vues depuis (sx,sy) : renvoie [indices, distances, cos]
 function sees(G,F,FG,mask,sx,sy,P){
  const R=P.R,cmin=P.cmin,out=[],dd=[],cc=[];
  const cx0=Math.max(0,Math.floor((sx-R-FG.x0)/FG.cs)),cx1=Math.min(FG.nx-1,Math.floor((sx+R-FG.x0)/FG.cs)),cy0=Math.max(0,Math.floor((sy-R-FG.y0)/FG.cs)),cy1=Math.min(FG.ny-1,Math.floor((sy+R-FG.y0)/FG.cs));
  for(let cy=cy0;cy<=cy1;cy++)for(let cx=cx0;cx<=cx1;cx++){const L=FG.cells[cy*FG.nx+cx];if(!L)continue;
   for(let k=0;k<L.length;k++){const f=L[k];if(mask&&!mask[f])continue;const i=f*4,vx=sx-F[i],vy=sy-F[i+1],d=Math.hypot(vx,vy);
    if(d<0.6||d>R)continue;const c=(vx*F[i+2]+vy*F[i+3])/d;if(c<cmin)continue;
    if(blocked(G,sx,sy,F[i]+F[i+2]*0.03,F[i+1]+F[i+3]*0.03))continue;out.push(f);dd.push(d);cc.push(c)}}
  return[out,dd,cc]}
 // cellules de sol/plafond visibles depuis (sx,sy) sur la grille FL, avec nr rayons
 function floor(G,sx,sy,R,FL,nr){
  const rd=new Float32Array(nr);for(let i=0;i<nr;i++){const a=i/nr*Math.PI*2;rd[i]=ray(G,sx,sy,Math.cos(a),Math.sin(a),R)}
  const cs=FL.cs,out=[],cx0=Math.max(0,Math.floor((sx-R-FL.x0)/cs)),cx1=Math.min(FL.nx-1,Math.floor((sx+R-FL.x0)/cs)),cy0=Math.max(0,Math.floor((sy-R-FL.y0)/cs)),cy1=Math.min(FL.ny-1,Math.floor((sy+R-FL.y0)/cs)),k=nr/(Math.PI*2);
  for(let cy=cy0;cy<=cy1;cy++){const py=FL.y0+(cy+.5)*cs-sy;for(let cx=cx0;cx<=cx1;cx++){const px=FL.x0+(cx+.5)*cs-sx,d=Math.hypot(px,py);if(d<0.6||d>R)continue;let i=Math.round((Math.atan2(py,px)+Math.PI*2)*k)%nr;if(d<=rd[i])out.push(cy*FL.nx+cx)}}
  return[Int32Array.from(out),rd]}
 // poids en m² de points (sol + plafond + murs) et recouvrement relatif
 function pts(nf,nc,Q){return nc*Q.cs*Q.cs*Q.fm+nf*Q.step*Q.hw}
 return{mkGrid,trav,blocked,ray,mkFaceGrid,sees,inter,floor,pts}
};
const G0=CORE();

// ---------- worker pour la proposition automatique ----------
const WSRC='('+function(CORE){
 const C=CORE();
 function path(d){
  const{g,nx,ny,x0,y0,cs,pts,start}=d,N=pts.length/2,nc=nx*ny;
  const cellOf=(x,y)=>{const cx=Math.floor((x-x0)/cs),cy=Math.floor((y-y0)/cs);return(cx<0||cy<0||cx>=nx||cy>=ny)?-1:cy*nx+cx};
  const snap=(x,y)=>{const c=cellOf(x,y);if(c<0)return-1;if(!g[c])return c;const seen=new Uint8Array(nc),q=[c],cx0=c%nx,cy0=(c/nx)|0,lim=Math.ceil(3/cs);seen[c]=1;
   for(let h=0;h<q.length;h++){const u=q[h],ux=u%nx,uy=(u/nx)|0;if(!g[u])return u;for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const vx=ux+dx,vy=uy+dy;if(vx<0||vy<0||vx>=nx||vy>=ny||Math.abs(vx-cx0)>lim||Math.abs(vy-cy0)>lim)continue;const v=vy*nx+vx;if(!seen[v]){seen[v]=1;q.push(v)}}}return-1};
  const src=[];for(let i=0;i<N;i++)src.push(snap(pts[i*2],pts[i*2+1]));
  const NB=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
  const dist=new Float32Array(nc),par=new Int32Array(nc);
  // tas binaire
  let hk=[],hv=[];const push=(k,v)=>{hk.push(k);hv.push(v);let i=hk.length-1;while(i>0){const p=(i-1)>>1;if(hk[p]<=hk[i])break;[hk[p],hk[i]]=[hk[i],hk[p]];[hv[p],hv[i]]=[hv[i],hv[p]];i=p}};
  const pop=()=>{const v=hv[0],k=hk[0],lk=hk.pop(),lv=hv.pop();if(hk.length){hk[0]=lk;hv[0]=lv;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<hk.length&&hk[l]<hk[m])m=l;if(r<hk.length&&hk[r]<hk[m])m=r;if(m===i)break;[hk[m],hk[i]]=[hk[i],hk[m]];[hv[m],hv[i]]=[hv[i],hv[m]];i=m}}return[k,v]};
  function search(s,targets,goal){dist.fill(Infinity);par.fill(-1);hk=[];hv=[];if(s<0)return;dist[s]=0;push(0,s);let left=targets?targets.size:0;const gx=goal>=0?goal%nx:0,gy=goal>=0?(goal/nx)|0:0;
   while(hk.length){const[k,u]=pop();const ux=u%nx,uy=(u/nx)|0,du=dist[u];if(goal>=0){if(u===goal)return;if(k>du+Math.hypot(ux-gx,uy-gy)+1e-6)continue}else if(k>du)continue;
    if(targets&&targets.has(u)){targets.delete(u);if(--left<=0&&!targets.size)return}
    for(const[dx,dy,w]of NB){const vx=ux+dx,vy=uy+dy;if(vx<0||vy<0||vx>=nx||vy>=ny)continue;const v=vy*nx+vx;if(g[v])continue;if(dx&&dy&&(g[uy*nx+vx]||g[vy*nx+ux]))continue;const nd=du+w;if(nd<dist[v]){dist[v]=nd;par[v]=u;push(goal>=0?nd+Math.hypot(vx-gx,vy-gy):nd,v)}}}}
  const D=new Float64Array(N*N),eu=(i,j)=>Math.hypot(pts[i*2]-pts[j*2],pts[i*2+1]-pts[j*2+1]);let unr=0;
  for(let i=0;i<N;i++){search(src[i],new Set(src.filter((c,j)=>j!==i&&c>=0)),-1);for(let j=0;j<N;j++){const t=src[j];D[i*N+j]=(src[i]>=0&&t>=0&&dist[t]<Infinity)?dist[t]*cs:eu(i,j)*3+50}postMessage({p:i/N*0.85})}
  const d2=(i,j)=>(D[i*N+j]+D[j*N+i])/2;
  // plus proche voisin puis 2-opt (départ fixe)
  const ord=[start],used=new Uint8Array(N);used[start]=1;for(let k=1;k<N;k++){const a=ord[k-1];let b=-1,bd=Infinity;for(let j=0;j<N;j++)if(!used[j]&&d2(a,j)<bd){bd=d2(a,j);b=j}used[b]=1;ord.push(b)}
  let imp=true,guard=0;while(imp&&guard++<200){imp=false;for(let i=1;i<N-1;i++)for(let k=i+1;k<N;k++){const a=ord[i-1],b=ord[i],c=ord[k],e=k+1<N?ord[k+1]:-1;const dl=d2(a,c)+(e>=0?d2(b,e):0)-d2(a,b)-(e>=0?d2(c,e):0);if(dl<-1e-6){let l=i,r=k;while(l<r){[ord[l],ord[r]]=[ord[r],ord[l]];l++;r--}imp=true}}}
  // trajets : A* entre stations consécutives, puis lissage en ligne droite
  const free=(a,b)=>{let x0=a%nx,y0=(a/nx)|0;const x1=b%nx,y1=(b/nx)|0,dx=Math.abs(x1-x0),dy=Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let er=dx-dy;for(;;){if(g[y0*nx+x0])return false;if(x0===x1&&y0===y1)return true;const e2=2*er;if(e2>-dy){er-=dy;x0+=sx}if(e2<dx){er+=dx;y0+=sy}}};
  const W=c=>[x0+((c%nx)+.5)*cs,y0+(((c/nx)|0)+.5)*cs];
  const legs=[],bad=[];let tot=0;
  for(let k=0;k+1<N;k++){const a=ord[k],b=ord[k+1],sa=src[a],sb=src[b];let pts2=null;
   if(sa>=0&&sb>=0){search(sa,null,sb);if(dist[sb]<Infinity){const cells=[];for(let c=sb;c!==-1;c=par[c])cells.push(c);cells.reverse();const keep=[cells[0]];let i=0;while(i<cells.length-1){let j=cells.length-1;while(j>i+1&&!free(cells[i],cells[j]))j--;keep.push(cells[j]);i=j}
     pts2=[pts[a*2],pts[a*2+1]];for(const c of keep.slice(1,-1))pts2.push(...W(c));pts2.push(pts[b*2],pts[b*2+1]);tot+=dist[sb]*cs}}
   if(!pts2){pts2=[pts[a*2],pts[a*2+1],pts[b*2],pts[b*2+1]];unr++;tot+=eu(a,b);bad.push(k)}
   legs.push(pts2.map(v=>Math.round(v*100)/100));postMessage({p:0.85+0.15*k/N})}
  postMessage({chem:{ord,legs,dist:tot,unr,bad}})}
 onmessage=e=>{
  if(e.data.type==='path'){path(e.data);return}
  const{seg,F,mask,cand,exist,P}=e.data;
  const G=C.mkGrid(seg,P.cs),FG=C.mkFaceGrid(F,4),nf=F.length/4,nc=cand.length/2;
  const vis=new Array(nc),cel=new Array(nc),tot=mask.reduce((a,b)=>a+b,0)||1,FL=P.FL,Q=P.Q,ncell=FL.nx*FL.ny;
  for(let c=0;c<nc;c++){vis[c]=Int32Array.from(C.sees(G,F,FG,mask,cand[c*2],cand[c*2+1],P)[0]);cel[c]=C.floor(G,cand[c*2],cand[c*2+1],P.R,FL,360)[0];if(c%40==0)postMessage({p:c/nc*0.8})}
  const cov=new Uint8Array(nf);let ncov=0;
  const chosen=[];// {x,y,new:bool,iso}
  for(const s of exist){const v=C.sees(G,F,FG,mask,s.x,s.y,P)[0];for(const f of v)if(!cov[f]){cov[f]=1;ncov++}chosen.push({x:s.x,y:s.y,ex:1})}
  const used=new Uint8Array(nc),los=new Map(),mk=(x,y,s)=>{const m=new Uint8Array(nf),mc=new Uint8Array(ncell),v=C.sees(G,F,FG,null,x,y,P)[0],cc=C.floor(G,x,y,P.R,FL,360)[0];for(const f of v)m[f]=1;for(const c of cc)mc[c]=1;s.w=C.pts(v.length,cc.length,Q);s.v=v;s.cl=cc;return[m,mc]},marks=chosen.map(s=>mk(s.x,s.y,s));
  const linked=c=>{const x=cand[c*2],y=cand[c*2+1],v=vis[c];for(let j=0;j<chosen.length;j++){const s=chosen[j];if(Math.hypot(s.x-x,s.y-y)>P.link)continue;const k=c+'_'+j;let ok=los.get(k);if(ok===undefined){ok=!C.blocked(G,x,y,s.x,s.y);los.set(k,ok)}if(!ok)continue;const[m,mc]=marks[j],cl=cel[c];let o=0,oc=0;for(let q=0;q<v.length;q++)o+=m[v[q]];for(let q=0;q<cl.length;q++)oc+=mc[cl[q]];const wc=C.pts(v.length,cl.length,Q);if(C.pts(o,oc,Q)/Math.max(1e-9,Math.min(wc,s.w))>=P.ov)return true}return false};
  const minGain=Math.max(3,Math.round(tot*0.004));
  while(chosen.filter(s=>!s.ex).length<P.max&&ncov/tot<P.obj){
   let best=-1,bg=0,bi=-1,big=0;
   for(let c=0;c<nc;c++){if(used[c])continue;const v=vis[c];if(v.length<5)continue;let g=0;for(let k=0;k<v.length;k++)if(!cov[v[k]])g++;
    if(g<minGain)continue;
    if(g>big){big=g;bi=c}
    if(g<=bg)continue;
    if(chosen.length&&!linked(c))continue;
    bg=g;best=c}
   let iso=false;
   if(best<0){if(bi<0)break;
    // station relais : la candidate reliée qui rapproche le plus de la zone isolée
    const tx=cand[bi*2],ty=cand[bi*2+1];let dn=1e9;for(const s of chosen)dn=Math.min(dn,Math.hypot(s.x-tx,s.y-ty));
    let br=-1,bd=dn-2;for(let c=0;c<nc;c++){if(used[c]||vis[c].length<5)continue;const d=Math.hypot(cand[c*2]-tx,cand[c*2+1]-ty);if(d>=bd)continue;if(!linked(c))continue;bd=d;br=c}
    if(br>=0)best=br;else{if(!P.relax)break;best=bi;iso=chosen.length>0}}
   used[best]=1;for(const f of vis[best])if(!cov[f]){cov[f]=1;ncov++}
   chosen.push({x:cand[best*2],y:cand[best*2+1],iso});{const s=chosen[chosen.length-1];marks.push(mk(s.x,s.y,s))}
   postMessage({p:0.8+0.2*Math.min(1,ncov/tot/P.obj),cov:ncov/tot,n:chosen.length});
  }
  // réparation : relier les groupes séparés (stations imposées aux portes, zones éloignées)
  const lk=(j,x,y,v,cl)=>{const s=chosen[j];if(Math.hypot(s.x-x,s.y-y)>P.link||(Math.abs(s.x-x)<1e-6&&Math.abs(s.y-y)<1e-6))return false;if(C.blocked(G,x,y,s.x,s.y))return false;const[m,mc]=marks[j];let o=0,oc=0;for(let q=0;q<v.length;q++)o+=m[v[q]];for(let q=0;q<cl.length;q++)oc+=mc[cl[q]];return C.pts(o,oc,Q)/Math.max(1e-9,Math.min(C.pts(v.length,cl.length,Q),s.w))>=P.ov};
  for(let it=0;it<80&&chosen.filter(s=>!s.ex).length<P.max;it++){
   const n=chosen.length,par=[...Array(n).keys()],f=i=>par[i]===i?i:(par[i]=f(par[i]));
   for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){if(f(i)===f(j))continue;const s=chosen[i];if(lk(j,s.x,s.y,s.v,s.cl))par[f(i)]=f(j)}
   const roots=new Set();for(let i=0;i<n;i++)roots.add(f(i));if(roots.size<=1)break;
   let best=-1,bk=1,bg=-1;
   for(let c=0;c<nc;c++){if(used[c])continue;const x=cand[c*2],y=cand[c*2+1],v=vis[c],cl=cel[c],rs=new Set();
    for(let j=0;j<n;j++){if(rs.has(f(j)))continue;if(lk(j,x,y,v,cl))rs.add(f(j))}
    if(rs.size<2)continue;let g=0;for(let k=0;k<v.length;k++)if(!cov[v[k]])g++;
    if(rs.size>bk||(rs.size===bk&&g>bg)){bk=rs.size;bg=g;best=c}}
   if(best<0)break;used[best]=1;for(const f2 of vis[best])if(!cov[f2]){cov[f2]=1;ncov++}
   const s={x:cand[best*2],y:cand[best*2+1],iso:false,rel:true};chosen.push(s);marks.push(mk(s.x,s.y,s));postMessage({p:0.99,cov:ncov/tot,n:chosen.length});
  }
  postMessage({done:chosen.filter(s=>!s.ex).map(s=>({x:s.x,y:s.y,iso:s.iso,rel:s.rel})),cov:ncov/tot});
 }
}.toString()+')('+CORE.toString()+')';

// ---------- état ----------
const $=id=>document.getElementById(id),cv=$('cv'),ctx=cv.getContext('2d');
const DEF={modele:'core',profExt:'std2',profInt:'std2',rExt:35,rInt:15,h:1.6,inc:80,cible:20,lExt:25,lInt:12,ov:30,porte:'1',esc:'1',pExt:5,pInt:1.2,obj:95,max:120,tSet:3,clot:'0',arbr:'0'};
// profils de la fiche « bonnes pratiques Trimble X » (durée réelle en s, espacement à 10 m en mm)
const PROF={'std-int':{n:'Standard · scan d\u2019intérieur',t:50,s:15,r:30},std2:{n:'Standard · 2 minutes',t:123,s:8},std4:{n:'Standard · 4 minutes',t:213,s:5},std6:{n:'Standard · 6 minutes',t:336,s:4},hv2:{n:'Haute vitesse · 2 minutes',t:87,s:8},hv4:{n:'Haute vitesse · 4 minutes',t:195,s:4},hv6:{n:'Haute vitesse · 6 minutes',t:368,s:3}};
const prof=ext=>PROF[(ext??cur?.ext)?S.profExt:S.profInt]||PROF.std2,s10=()=>prof().s,tScan=ext=>prof(ext).t/60;
const MAXR={corelt:40,core:80,premium:150};
let S=Object.assign({},DEF);
let SITE=null,IDX=[],LV={},plan='EXT',cur=null; // cur: géométrie du plan courant
let stations=new Map(); // id -> doc
let selId=null,tool='sel',allFov=false,zone={};// zone par plan
const view={cx:0,cy:0,k:2};
const OX=403500,OY=169500;
let db=null,dl=null,local=true;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- chargement ----------
const getPlan=id=>window.DUL.plans(id);
async function boot(first){
 try{[SITE,IDX]=await Promise.all([getPlan('site'),getPlan('index')])}catch(e){$('load').hidden=false;$('loadTxt').textContent='Plans introuvables : un administrateur doit les importer (Réglages › Plans du lycée).';return false}
 $('load').hidden=true;
 try{const z=JSON.parse(localStorage.getItem('dulzone')||'{}');zone=z||{}}catch(e){}
 buildNav();fillSettings();
 await setPlan(first&&(first==='EXT'||IDX.some(l=>l.id===first))?first:'EXT',true);
 connect();return true
}
async function connect(){
 const t=setTimeout(()=>setSync(false,'Hors ligne : les modifications partiront au retour du réseau'),10000);
 db=window.DUL.db;
 if(!db){clearTimeout(t);setSync(false);return}
 db.collection('stations').onSnapshot(snap=>{clearTimeout(t);setSync(true);
  if(snap.metadata.fromCache&&!snap.size)return;
  const m=new Map();for(const d of snap.docs)m.set(d.id,Object.assign({id:d.id},d.data()));
  // première synchro : pousse les stations locales absentes du partage
  local=false;
  stations=m;invalidate();refresh();hook()},e=>{clearTimeout(t);setSync(false,'Accès refusé ou hors ligne')});
 db.collection('chemins').onSnapshot(snap=>{for(const d of snap.docs){const v=d.data();CHEM.set(d.id,{plan:d.id,ids:v.ids||[],legs:(v.legs||[]).map(l=>l.p||[]),bad:v.bad||[],dist:v.dist||0,unr:v.unr||0,sig:v.sig||'',maj:v.maj})}req();chemInfo()},()=>{});
 db.doc('reglages/projet').onSnapshot(sn=>{if(sn.exists){Object.assign(S,sn.data());fillSettings();invalidate(true);refresh()}},()=>{});
}
function setSync(on,txt){$('sync').classList.toggle('on',on);$('syncTxt').textContent=txt||(on?'Synchronisé':'Hors ligne')}
function hook(){try{window.DUL.onData&&window.DUL.onData()}catch(e){console.error(e)}}
function persistLocal(){try{localStorage.setItem('dulzone',JSON.stringify(zone))}catch(e){}}
const pend=new Map();
function save(s){persistLocal();if(!db)return;
 // une écriture à la fois par document
 const run=async()=>{const cur=stations.get(s.id);try{if(cur){const o=Object.assign({},cur);delete o.id;await db.doc('stations/'+s.id).set(o)}else await db.doc('stations/'+s.id).delete()}catch(e){}const n=pend.get(s.id);pend.delete(s.id);if(n&&n.again)save(s)};
 if(pend.has(s.id)){pend.get(s.id).again=true;return}pend.set(s.id,{});run()}
let sT=0;function saveS(){persistLocal();clearTimeout(sT);sT=setTimeout(()=>{if(db)db.doc('reglages/projet').set(Object.assign({},S)).catch(()=>{})},600)}

// ---------- plans ----------
const BMETA={A:'Internat, salles, self',B:'Vie scolaire',C:'Internat',D:'Ateliers, salles',E:'CDI, salles de classe',F:'Administratif',G:'Ateliers',H:'Gymnase',I:'Infirmerie',J:'Logement',K:'Accueil, logement',L:'Logements'};
let curB='EXT';
const LVN=n=>n<0?(n===-1?'Sous-sol':'Sous-sol '+n):n===0?'RDC':'R+'+n;
function levelsOf(b){return IDX.filter(l=>l.b===b).sort((a,c)=>a.n-c.n)}
function defaultLevel(b){const ls=levelsOf(b);return(ls.find(l=>l.n===0)||ls[0]).id}
function counts(p){let t=0,d=0;for(const s of stations.values())if(s.plan===p){t++;if(s.statut==='scannee')d++}return[d,t]}
function bCounts(b){let t=0,d=0;for(const s of stations.values())if(s.plan!=='EXT'&&s.plan[0]===b){t++;if(s.statut==='scannee')d++}return[d,t]}
function buildNav(){
 const el=$('pnav');if(!el)return;
 el.onclick=e=>{const b=e.target.closest('[data-p]');if(b){goPlan(b.dataset.p);return}const g=e.target.closest('[data-b]');if(g)goPlan(defaultLevel(g.dataset.b))};
 $('lvUp').onclick=()=>step(1);$('lvDown').onclick=()=>step(-1);$('goExt').onclick=()=>goPlan('EXT');
 $('crumb').onclick=e=>{const b=e.target.closest('[data-p]');if(b)goPlan(b.dataset.p)};
 $('pselect').onchange=e=>goPlan(e.target.value);
 renderNav()}
function step(d){if(plan==='EXT')return;const ls=levelsOf(plan[0]),i=ls.findIndex(l=>l.id===plan),j=i+d;if(j>=0&&j<ls.length)goPlan(ls[j].id)}
function goPlan(id){if(location.hash!=='#/plan/'+id)history.pushState(null,'','#/plan/'+id);window.DUL.show&&window.DUL.show('plan',true);return setPlan(id)}
function renderNav(){
 const el=$('pnav');if(!el||!IDX.length)return;
 const bs=[...new Set(IDX.map(l=>l.b))];
 const pr=(d,t)=>t?`<span class="pc">${d}/${t}</span>`:'';
 el.innerHTML=`<button class="pn ext" data-p="EXT" aria-current="${plan==='EXT'}"><span class="lt">⌂</span>Extérieurs ${pr(...counts('EXT'))}</button>`+
  bs.map(b=>{const open=curB===b,[d,t]=bCounts(b);return`<div class="pg${open?' open':''}"><button class="pn" data-b="${b}" aria-expanded="${open}"><span class="lt">${b}</span><span class="pnm">${esc(BMETA[b])}</span>${pr(d,t)}</button>${open?`<div class="lv">${levelsOf(b).slice().reverse().map(l=>`<button data-p="${l.id}" aria-current="${l.id===plan}">${LVN(l.n)} <small>${esc(l.nom)}</small>${pr(...counts(l.id))}</button>`).join('')}</div>`:''}</div>`}).join('');
 const sel=$('pselect');sel.innerHTML=`<option value="EXT">Extérieurs</option>`+bs.map(b=>`<optgroup label="Bât. ${b} · ${esc(BMETA[b])}">${levelsOf(b).map(l=>`<option value="${l.id}">Bât. ${b} · ${LVN(l.n)}</option>`).join('')}</optgroup>`).join('');sel.value=plan;
 if(plan==='EXT'){$('crumb').innerHTML=`<b>Extérieurs</b><span class="sub">Double-cliquez un bâtiment pour l'ouvrir</span>`;$('lvUp').disabled=$('lvDown').disabled=true;$('goExt').hidden=true}
 else{const L=IDX.find(l=>l.id===plan),ls=levelsOf(curB),i=ls.findIndex(l=>l.id===plan);$('crumb').innerHTML=`<button data-p="EXT">Extérieurs</button><span class="sep">›</span><button data-p="${defaultLevel(curB)}">Bât. ${curB}</button><span class="sep">›</span><b>${LVN(L.n)} · ${esc(L.nom)}</b>`;$('lvUp').disabled=i>=ls.length-1;$('lvDown').disabled=i<=0;$('goExt').hidden=false}
 if(plan==='EXT'){$('planInfo').textContent='Plan masse : façades de tous les bâtiments. Obstacles : contours des bâtiments'+(S.clot==='1'?', clôtures':'')+(S.arbr==='1'?', arbres':'')+'.';return}
 const L=IDX.find(l=>l.id===plan);$('planInfo').textContent=`Bâtiment ${curB} · ${BMETA[curB]} · ${L.nom} · ${L.murs} segments de murs et cloisons.`;
}
function renderPlanChips(){renderNav()}
async function setPlan(id,first){
 plan=id;curB=id==='EXT'?'EXT':id[0];selId=null;
 if(id!=='EXT'&&!LV[id]){$('load').hidden=false;$('loadTxt').textContent='Chargement du niveau…';try{LV[id]=await getPlan(id)}catch(e){$('loadTxt').textContent='Niveau introuvable.';return}$('load').hidden=true}
 renderPlanChips();invalidate(true);build();fit();refresh();
}
// ---------- construction de la géométrie du plan courant ----------
function inPoly(p,x,y){let c=false;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const xi=p[i],yi=p[i+1],xj=p[j],yj=p[j+1];if((yi>y)!=(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c}return c}
let cur_polys=null;
function build(){
 const ext=plan==='EXT';cur_polys=null;
 let obs,tgt,area;
 if(ext){
  obs=SITE.bati.slice();if(S.clot==='1')obs=obs.concat(SITE.clot);if(S.arbr==='1')obs=obs.concat(SITE.arbr);
  tgt=SITE.bati;const Z=SITE.zone,B=SITE.fp;
  area=(x,y)=>x>Z[0]&&x<Z[2]&&y>Z[1]&&y<Z[3]&&!B.some(p=>inPoly(p,x,y));
 }else{
  const L=LV[plan];obs=L.w;tgt=L.w;
  const polys=L.o.length?L.o:SITE.fp.filter(p=>{const l=IDX.find(i=>i.id===plan).bbox;for(let i=0;i<p.length;i+=2)if(p[i]>l[0]&&p[i]<l[2]&&p[i+1]>l[1]&&p[i+1]<l[3])return true;return false});
  area=(x,y)=>polys.some(p=>inPoly(p,x,y));cur_polys=polys;
 }
 const G=G0.mkGrid(Float64Array.from(obs),ext?3:1);
 const step=ext?0.6:0.3,free=ext?1:0.6,F=[],FS=[];
 for(let i=0;i<tgt.length;i+=4){const x1=tgt[i],y1=tgt[i+1],x2=tgt[i+2],y2=tgt[i+3],L=Math.hypot(x2-x1,y2-y1);if(L<0.05)continue;
  const n=Math.max(1,Math.round(L/step)),nx=-(y2-y1)/L,ny=(x2-x1)/L;
  for(let k=0;k<n;k++){const t=(k+.5)/n,px=x1+(x2-x1)*t,py=y1+(y2-y1)*t;
   for(const sg of[1,-1]){const ax=nx*sg,ay=ny*sg;if(!area(px+ax*0.12,py+ay*0.12))continue;
    if(G0.ray(G,px+ax*0.02,py+ay*0.02,ax,ay,free)<free-0.01)continue;
    F.push(px,py,ax,ay);FS.push(L/n)}}}
 const fcs=ext?1:0.25,FL={x0:G.x0,y0:G.y0,cs:fcs,nx:Math.ceil(G.nx*G.cs/fcs),ny:Math.ceil(G.ny*G.cs/fcs)};
 cur={ext,G,obs:Float64Array.from(obs),F:Float64Array.from(F),FS,area,FG:G0.mkFaceGrid(F,4),FL,Q:{cs:fcs,fm:ext?1:2,step,hw:ext?6:3}};
 cur.nf=F.length/4;
}
function P(){const ext=cur.ext;return{R:Math.min(ext?S.rExt:S.rInt,MAXR[S.modele]||150,prof().r||999),cmin:Math.cos(S.inc*Math.PI/180),link:ext?S.lExt:S.lInt,ov:S.ov/100,obj:S.obj/100,max:S.max,cs:ext?3:1,relax:true,FL:cur.FL,Q:cur.Q}}
function zoneMask(){const z=zone[plan];if(!z)return null;const m=new Uint8Array(cur.nf),F=cur.F;for(let f=0;f<cur.nf;f++){const x=F[f*4],y=F[f*4+1];m[f]=(x>=z.x0&&x<=z.x1&&y>=z.y0&&y<=z.y1)?1:0}return m}

// ---------- calcul de couverture ----------
let cache=new Map(),covDirty=true,COV=null;
function invalidate(all){if(all)cache=new Map();covDirty=true}
function planStations(){return[...stations.values()].filter(s=>s.plan===plan).sort((a,b)=>(a.ordre||0)-(b.ordre||0)||String(a.nom).localeCompare(b.nom))}
function visOf(s){const k=s.id+'|'+s.x+'|'+s.y;let v=cache.get(k);if(!v){const p=P(),r=G0.sees(cur.G,cur.F,cur.FG,null,s.x,s.y,p);const fl=G0.floor(cur.G,s.x,s.y,p.R,cur.FL,720);v={f:r[0],d:r[1],c:r[2],cells:fl[0],fov:fovFrom(s.x,s.y,fl[1])};cache.set(k,v)}return v}
function fovFrom(x,y,rd){const n=rd.length,pts=new Float32Array(n*2);for(let i=0;i<n;i++){const a=i/n*Math.PI*2;pts[i*2]=x+Math.cos(a)*rd[i];pts[i*2+1]=y+Math.sin(a)*rd[i]}return pts}
function computeCov(){
 if(!covDirty&&COV)return COV;
 const st=planStations(),nf=cur.nf,best=new Float32Array(nf).fill(Infinity),cnt=new Uint8Array(nf),mask=zoneMask();
 const per=new Map();
 for(const s of st){const v=visOf(s);per.set(s.id,v);for(let k=0;k<v.f.length;k++){const f=v.f[k],sp=s10()*v.d[k]/10/v.c[k];if(sp<best[f])best[f]=sp;if(cnt[f]<255)cnt[f]++}}
 let tot=0,seen=0,good=0;for(let f=0;f<nf;f++){if(mask&&!mask[f])continue;tot++;if(cnt[f]){seen++;if(best[f]<=S.cible)good++}}
 // liaisons
 const p=P(),links=[],adj=new Map(st.map(s=>[s.id,[]]));
 for(let i=0;i<st.length;i++)for(let j=i+1;j<st.length;j++){const a=st[i],b=st[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d>p.link)continue;if(G0.blocked(cur.G,a.x,a.y,b.x,b.y))continue;
  const A=per.get(a.id),B=per.get(b.id);if(!A.f.length&&!A.cells.length)continue;const sa=A.fset||(A.fset=new Set(A.f)),ca=A.cset||(A.cset=new Set(A.cells));let o=0,oc=0;for(const f of B.f)if(sa.has(f))o++;for(const c of B.cells)if(ca.has(c))oc++;const Q=cur.Q,r=G0.pts(o,oc,Q)/Math.max(1e-9,Math.min(G0.pts(A.f.length,A.cells.length,Q),G0.pts(B.f.length,B.cells.length,Q)));
  const ok=r>=p.ov;links.push({a,b,ok,r});if(ok){adj.get(a.id).push(b.id);adj.get(b.id).push(a.id)}}
 const comp=new Map();let ng=0;for(const s of st){if(comp.has(s.id))continue;ng++;const q=[s.id];comp.set(s.id,ng);while(q.length){const u=q.pop();for(const w of adj.get(u))if(!comp.has(w)){comp.set(w,ng);q.push(w)}}}
 const iso=st.filter(s=>st.length>1&&!adj.get(s.id).length).map(s=>s.id);
 COV={best,cnt,tot,seen,good,links,ng,iso:new Set(iso),per,mask};covDirty=false;return COV}

// ---------- dessin ----------
let W=0,H=0,dpr=1,raf=0;
function resize(){const r=$('stage').getBoundingClientRect();dpr=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;cv.width=W*dpr|0;cv.height=H*dpr|0;draw()}
const X=x=>(x-view.cx)*view.k+W/2,Y=y=>H/2-(y-view.cy)*view.k;
const wx=px=>(px-W/2)/view.k+view.cx,wy=py=>(H/2-py)/view.k+view.cy;
function req(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
function lines(a,col,w){if(!a||!a.length)return;ctx.strokeStyle=col;ctx.lineWidth=w;ctx.beginPath();for(let i=0;i<a.length;i+=4){ctx.moveTo(X(a[i]),Y(a[i+1]));ctx.lineTo(X(a[i+2]),Y(a[i+3]))}ctx.stroke()}
function poly(p,fill,stroke,w){ctx.beginPath();for(let i=0;i<p.length;i+=2)i?ctx.lineTo(X(p[i]),Y(p[i+1])):ctx.moveTo(X(p[i]),Y(p[i+1]));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=w||1;ctx.stroke()}}
function draw(){
 if(!cur)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#1E2B52';ctx.fillRect(0,0,W,H);
 const ext=cur.ext;
 // contexte du site
 if(ext){const Z=SITE.zone;ctx.fillStyle='#24335E';ctx.fillRect(X(Z[0]),Y(Z[3]),(Z[2]-Z[0])*view.k,(Z[3]-Z[1])*view.k);lines(SITE.voie,'#3A4C80',1);lines(SITE.vege,'#3A4C80',1);lines(SITE.arbr,S.arbr==='1'?'#7F93C4':'#46598F',1);lines(SITE.clot,S.clot==='1'?'#C9D4F0':'#46598F',1)}
 for(const p of SITE.fp)poly(p,ext?'#2B3B6B':'#24335E',ext?null:'#3A4C80',1);
 if(ext){lines(SITE.bati,'#F4F8FF',1.2)}
 else{const L=LV[plan];for(const p of L.o)poly(p,'#24335E',null);lines(L.m,'#6F86C6',1);lines(L.e,'#6F86C6',1);lines(L.w,'#F4F8FF',1.1)}
 // étiquettes bâtiments
 ctx.font='700 '+Math.max(12,Math.min(28,view.k*4))+'px Montserrat,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 for(const t of SITE.lab){if(t[3]<2.5||!/^[A-L]$/.test(t[2]))continue;ctx.fillStyle=ext?'#9FC1FF':'#9FC1FF66';ctx.fillText(t[2],X(t[0]),Y(t[1]))}
 const C=computeCov(),st=planStations();
 // champs de vision
 const fovs=allFov?st:st.filter(s=>s.id===selId);
 const now=performance.now();let more=false;
 for(const s of fovs){const v=C.per.get(s.id);if(!v)continue;const sel=s.id===selId,fill=sel?'#9FC1FF38':'#9FC1FF18',stroke=sel?'#9FC1FFaa':null;
  if(AN&&AN.id===s.id&&!RM){const p=Math.min(1,(now-AN.t0)/700),e=1-Math.pow(1-p,3),n=v.fov.length/2,lim=Math.max(2,Math.floor(n*e));
   if(p<1){more=true;ctx.beginPath();ctx.moveTo(X(s.x),Y(s.y));for(let i=0;i<lim;i++)ctx.lineTo(X(v.fov[i*2]),Y(v.fov[i*2+1]));ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    const a=e*Math.PI*2;ctx.strokeStyle='#F89406';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(X(s.x),Y(s.y));const k=Math.min(lim,n-1);ctx.lineTo(X(v.fov[k*2]),Y(v.fov[k*2+1]));ctx.stroke();continue}}
  poly(v.fov,fill,stroke,1)}
 // faces
 const F=cur.F,off=Math.min(0.15,3/view.k),cols=[[],[],[]];
 for(let f=0;f<cur.nf;f++){if(C.mask&&!C.mask[f])continue;const i=f*4,h=cur.FS[f]/2,x=F[i]+F[i+2]*off,y=F[i+1]+F[i+3]*off,tx=-F[i+3]*h,ty=F[i+2]*h;
  const g=C.cnt[f]?(C.best[f]<=S.cible?0:1):2;cols[g].push(x-tx,y-ty,x+tx,y+ty)}
 const lw=Math.max(1.5,Math.min(4,view.k*0.25));lines(cols[2],'#FF5C85',lw);lines(cols[1],'#ffffffcc',lw);lines(cols[0],'#9FC1FF',lw);
 // zone
 const z=zone[plan];if(z){ctx.setLineDash([6,4]);ctx.strokeStyle='#F89406';ctx.lineWidth=1.5;ctx.strokeRect(X(z.x0),Y(z.y1),(z.x1-z.x0)*view.k,(z.y1-z.y0)*view.k);ctx.setLineDash([])}
 if(drag&&drag.zone){ctx.strokeStyle='#F89406';ctx.setLineDash([6,4]);const a=drag.zone;ctx.strokeRect(Math.min(a.x0,a.x1),Math.min(a.y0,a.y1),Math.abs(a.x1-a.x0),Math.abs(a.y1-a.y0));ctx.setLineDash([])}
 // cheminement
 const ch=CHEM.get(plan);if(ch&&showChem){ctx.lineWidth=3;ctx.strokeStyle='#F89406';ctx.setLineDash([]);ctx.lineJoin='round';
  const bad=new Set(ch.bad||[]);ch.legs.forEach((leg,li)=>{if(leg.length<4)return;const nok=bad.has(li);ctx.strokeStyle=nok?'#FF5C85':'#F89406';ctx.setLineDash(nok?[6,5]:[]);ctx.beginPath();ctx.moveTo(X(leg[0]),Y(leg[1]));for(let i=2;i<leg.length;i+=2)ctx.lineTo(X(leg[i]),Y(leg[i+1]));ctx.stroke();
   // flèche au milieu du trajet
   let L=0;for(let i=2;i<leg.length;i+=2)L+=Math.hypot(leg[i]-leg[i-2],leg[i+1]-leg[i-1]);let acc=0;for(let i=2;i<leg.length;i+=2){const d=Math.hypot(leg[i]-leg[i-2],leg[i+1]-leg[i-1]);if(acc+d>=L/2&&d>0){const t=(L/2-acc)/d,mx=leg[i-2]+(leg[i]-leg[i-2])*t,my=leg[i-1]+(leg[i+1]-leg[i-1])*t,a=Math.atan2(-(leg[i+1]-leg[i-1]),leg[i]-leg[i-2]),px=X(mx),py=Y(my);ctx.fillStyle='#F89406';ctx.beginPath();ctx.moveTo(px+Math.cos(a)*8,py+Math.sin(a)*8);ctx.lineTo(px+Math.cos(a+2.5)*8,py+Math.sin(a+2.5)*8);ctx.lineTo(px+Math.cos(a-2.5)*8,py+Math.sin(a-2.5)*8);ctx.closePath();ctx.fill();break}acc+=d}});ctx.setLineDash([])}
 // stations des autres plans (intérieurs vus depuis l'extérieur, niveaux voisins)
 if(showVois){ctx.font='700 9px Montserrat,sans-serif';for(const s of ghosts()){const x=X(s.x),y=Y(s.y);ctx.beginPath();ctx.arc(x,y,cur.ext?3.5:6,0,7);ctx.fillStyle=s.statut==='scannee'?'#9FC1FFcc':'#C9D4F044';ctx.fill();if(!cur.ext){ctx.strokeStyle='#C9D4F0aa';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle='#F4F8FF';ctx.fillText(s.g,x,y+0.5)}}}
 // liaisons
 for(const l of C.links){if(!l.ok)continue;ctx.strokeStyle='#F4F8FF88';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(X(l.a.x),Y(l.a.y));ctx.lineTo(X(l.b.x),Y(l.b.y));ctx.stroke()}
 // zone aveugle + stations
 const blind=S.h*Math.tan(39*Math.PI/180);
 ctx.font='700 12px Montserrat,sans-serif';
 for(const s of st){const x=X(s.x),y=Y(s.y),sel=s.id===selId,iso=C.iso.has(s.id);
  if(view.k*blind>4){ctx.beginPath();ctx.arc(x,y,blind*view.k,0,7);ctx.fillStyle='#1E2B5299';ctx.fill();ctx.strokeStyle='#C9D4F066';ctx.setLineDash([3,3]);ctx.lineWidth=1;ctx.stroke();ctx.setLineDash([])}
  const r=sel?15:12;ctx.beginPath();if(s.esc!=null){ctx.moveTo(x,y-r-3);ctx.lineTo(x+r+2,y+r);ctx.lineTo(x-r-2,y+r);ctx.closePath()}else if(s.porte){ctx.moveTo(x,y-r-2);ctx.lineTo(x+r+2,y);ctx.lineTo(x,y+r+2);ctx.lineTo(x-r-2,y);ctx.closePath()}else ctx.arc(x,y,r,0,7);ctx.fillStyle=s.statut==='scannee'?'#9FC1FF':iso?'#FF5C85':s.statut==='proposee'?'#2B3B6B':'#F4F8FF';ctx.fill();
  ctx.lineWidth=sel?3:1.5;ctx.strokeStyle=sel?'#FF5C85':'#9FC1FF';ctx.stroke();
  ctx.fillStyle=s.statut==='proposee'?'#F4F8FF':'#1E2B52';ctx.fillText(String(s.nom).replace(/^S/,''),x,y+0.5);if(s.statut==='scannee'){ctx.fillStyle='#1E2B52';ctx.beginPath();ctx.arc(x+r*0.8,y-r*0.8,6,0,7);ctx.fill();ctx.strokeStyle='#9FC1FF';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x+r*0.8-3,y-r*0.8);ctx.lineTo(x+r*0.8-1,y-r*0.8+2.5);ctx.lineTo(x+r*0.8+3,y-r*0.8-2.5);ctx.stroke()}}
 // onde autour de la station sélectionnée
 if(AN&&!RM){const p=(now-AN.t0)/900,s=stations.get(AN.id);if(p<1&&s&&s.plan===plan){ctx.beginPath();ctx.arc(X(s.x),Y(s.y),14+p*46,0,7);ctx.strokeStyle=`rgba(248,148,6,${(1-p).toFixed(3)})`;ctx.lineWidth=2.5;ctx.stroke();more=true}}
 if(more)req();
 // échelle
 const m=[1,2,5,10,20,50,100].find(v=>v*view.k>70)||100;ctx.fillStyle='#C9D4F0';ctx.fillRect(W-20-m*view.k,H-22,m*view.k,3);ctx.textAlign='right';ctx.font='600 12px Montserrat,sans-serif';ctx.fillText(m+' m',W-20,H-34);
}
function fit(){if(!W){const r=$('stage').getBoundingClientRect();W=r.width;H=r.height}const z=zone[plan];let b;
 if(z)b=[z.x0,z.y0,z.x1,z.y1];else if(cur.ext)b=SITE.zone.slice();
 else b=IDX.find(l=>l.id===plan).bbox;
 view.cx=(b[0]+b[2])/2;view.cy=(b[1]+b[3])/2;view.k=Math.max(0.3,Math.min((W-40)/(b[2]-b[0]),Math.max(60,H-120)/(b[3]-b[1])));req()}

// ---------- panneau ----------
function refresh(){
 if(!cur)return;const C=computeCov(),st=planStations();
 const pc=C.tot?C.seen/C.tot:0;$('kCov').textContent=Math.round(pc*100)+' %';
 $('kCovTxt').textContent=`des parois ${zone[plan]?'de la zone':'du plan'} sont vues, ${C.tot?Math.round(C.good/C.tot*100):0} % avec la densité visée`;
 $('kBarG').style.width=(C.tot?C.good/C.tot*100:0)+'%';$('kBarW').style.width=(C.tot?(C.seen-C.good)/C.tot*100:0)+'%';
 $('kSt').textContent=st.length;const mn=st.length*(tScan()+ +S.tSet);$('kTime').textContent=st.length?(mn>=60?Math.floor(mn/60)+' h '+String(Math.round(mn%60)).padStart(2,'0'):Math.round(mn)+' min'):'–';
 $('kGrp').textContent=st.length?C.ng:'–';
 const w=[];if(C.ng>1)w.push(`${C.ng} groupes de stations ne sont pas reliés entre eux : ajoutez une station de liaison ou prévoyez des cibles.`);if(C.iso.size)w.push(`${C.iso.size} station(s) isolée(s), en rose sur le plan.`);const all=stations.size;if(all>250)w.push(`${all} stations sur tout le projet : la fiche Trimble conseille 250 scans au plus par projet Perspective, faites un projet par bâtiment puis fusionnez.`);
 $('kWarn').hidden=!w.length;$('kWarn').textContent=w.join(' ');
 // liste
 $('stList').innerHTML=st.map((s,i)=>`<li class="${s.statut==='scannee'?'done':''}"><label class="ck" title="Scannée"><input type="checkbox" data-ck="${esc(s.id)}" ${s.statut==='scannee'?'checked':''} aria-label="Station ${esc(s.nom)} scannée"></label><button data-id="${esc(s.id)}" aria-current="${s.id===selId}"><b>${esc(s.nom)}</b><span>${s.porte?'porte · ':s.esc!=null?(s.esc?'mi-palier · ':'palier · '):''}${C.per.get(s.id)?C.per.get(s.id).f.length:0} pts de paroi${C.iso.has(s.id)?' · isolée':''}</span><span class="tag ${s.statut==='scannee'?'s':s.statut==='a-reprendre'?'r':s.statut==='validee'?'v':''}">${esc(LBL[s.statut]||s.statut)}</span></button></li>`).join('')||'<li class="note">Aucune station sur ce plan. Utilisez + Station ou la proposition automatique.</li>';
 avance();chemInfo();editor();renderNav();req();hook();
}
const LBL={proposee:'proposée',validee:'validée',scannee:'scannée','a-reprendre':'à reprendre'};
function editor(){
 const s=stations.get(selId),el=$('editor');if(!s||s.plan!==plan){el.innerHTML='<p class="note">Sélectionnez une station sur le plan ou dans la liste.</p>';return}
 const C=computeCov(),v=C.per.get(s.id)||{f:[],d:[],c:[]};let uniq=0;for(const f of v.f)if(C.cnt[f]===1)uniq++;
 const dmax=v.d.length?Math.max(...v.d):0,dm=v.d.length?v.d.reduce((a,b)=>a+b,0)/v.d.length:0,blind=(s.h||S.h)*Math.tan(39*Math.PI/180);
 const nl=C.links.filter(l=>l.ok&&(l.a.id===s.id||l.b.id===s.id)).map(l=>(l.a.id===s.id?l.b:l.a).nom);
 if(el.dataset.id===s.id&&el.contains(document.activeElement)){upd();return}
 el.dataset.id=s.id;
 el.innerHTML=`<div class="ed"><div class="g2"><label>Nom<input id="e_nom" value="${esc(s.nom)}"></label><label>Statut<select id="e_st">${Object.entries(LBL).map(([k,l])=>`<option value="${k}"${s.statut===k?' selected':''}>${l}</option>`).join('')}</select></label></div>
 <div class="g2"><label>Hauteur trépied (m)<input id="e_h" type="number" step="0.05" min="0.3" max="3" value="${esc(s.h??S.h)}"></label><label>Campagne<input id="e_c" value="${esc(s.campagne||'')}" placeholder="ex. C1"></label></div>
 <label>Note<textarea id="e_n" rows="2">${esc(s.note||'')}</textarea></label>
 <dl id="e_dl"></dl>
 <svg viewBox="0 0 300 92" role="img" aria-label="Coupe du champ vertical du X9" style="width:100%"><line x1="0" y1="80" x2="300" y2="80" stroke="#C9D0DE"/><path d="M150 ${80-Math.min(60,(s.h||S.h)*30)} L${150-blind*30} 80 L${150+blind*30} 80 Z" fill="#DF0D4622" stroke="#DF0D46"/><path d="M150 ${80-Math.min(60,(s.h||S.h)*30)} m0 0 L${150-blind*30} 80 M150 ${80-Math.min(60,(s.h||S.h)*30)} L${150+blind*30} 80" stroke="#DF0D46"/><line x1="150" y1="80" x2="150" y2="${80-Math.min(60,(s.h||S.h)*30)}" stroke="#5C6370"/><circle cx="150" cy="${80-Math.min(60,(s.h||S.h)*30)}" r="5" fill="#455C98"/><text x="4" y="14" fill="#5C6370" font-size="11">Champ vertical 282° : cône aveugle de 78° sous l'appareil</text><text x="${150+blind*30+6}" y="76" fill="#DF0D46" font-size="11">${blind.toFixed(2)} m</text></svg>
 <div class="row"><button class="btn alt" id="e_go">Centrer</button><button class="btn del" id="e_del">Supprimer</button></div></div>`;
 const set=(k,val)=>{const o=Object.assign({},stations.get(s.id));o[k]=val;o.maj=Date.now();stations.set(s.id,o);save(o);if(k==='h'){invalidate();req()}};
 $('e_nom').onchange=e=>{set('nom',e.target.value.trim()||s.nom);refresh()};$('e_st').onchange=e=>{set('statut',e.target.value);refresh()};
 $('e_h').onchange=e=>{set('h',Math.max(0.3,Math.min(3,+e.target.value||S.h)));refresh()};$('e_c').onchange=e=>set('campagne',e.target.value);$('e_n').onchange=e=>set('note',e.target.value);
 $('e_go').onclick=()=>{view.cx=s.x;view.cy=s.y;req()};$('e_del').onclick=()=>delSel();
 upd();
 function upd(){const d=$('e_dl');if(!d)return;const sp=dm?s10()*dm/10:0;
  d.innerHTML=`<dt>Parois vues</dt><dd>${v.f.length} points (${(v.f.length*(cur.ext?0.6:0.3)).toFixed(0)} m linéaires de face)</dd><dt>Vues par elle seule</dt><dd>${uniq}</dd><dt>Distance moyenne / max</dt><dd>${dm.toFixed(1)} m / ${dmax.toFixed(1)} m</dd><dt>Espacement moyen</dt><dd>${sp.toFixed(1)} mm (visé ${S.cible} mm)</dd><dt>Reliée à</dt><dd>${nl.length?esc(nl.join(', ')):'<span style="color:var(--pink)">aucune station</span>'}</dd><dt>Position</dt><dd>X ${(s.x+OX).toFixed(2)} · Y ${(s.y+OY).toFixed(2)}</dd>`}
}
const RMq=matchMedia('(prefers-reduced-motion: reduce)');let RM=RMq.matches;RMq.addEventListener?.('change',e=>{RM=e.matches});let AN=null;
function select(id){if(id&&id!==selId)AN={id,t0:performance.now()};selId=id;if(id)showTab('sta');refresh()}
function delSel(){const s=stations.get(selId);if(!s)return;stations.delete(s.id);save(s);selId=null;invalidate();refresh()}
function nextName(){const n=planStations().map(s=>+String(s.nom).replace(/\D/g,'')||0);return'S'+String((n.length?Math.max(...n):0)+1).padStart(2,'0')}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function addStation(x,y,extra){const st=planStations();const s=Object.assign({id:uid(),plan,x:+x.toFixed(2),y:+y.toFixed(2),h:S.h,nom:nextName(),statut:'validee',campagne:'',note:'',ordre:(st.length?Math.max(...st.map(s=>s.ordre||0)):0)+1,maj:Date.now()},extra||{});stations.set(s.id,s);save(s);invalidate();return s}

// ---------- onglets, outils ----------
function showTab(t){if(t==='sta'){const e=$('editor');if(e&&e.getBoundingClientRect().top>innerHeight)e.scrollIntoView({block:'nearest'})}}
const HINT={sel:'Glissez pour vous déplacer. Cliquez une station pour la sélectionner ; pour la déplacer, maintenez-la 0,3 s puis faites-la glisser.',add:'Cliquez dans une zone libre pour poser une station. Le champ de vision s\u2019affiche aussitôt.',zone:'Tracez un rectangle : la couverture et la proposition automatique se limitent à cette zone. Cliquez sans glisser pour l\u2019effacer.'};
document.querySelector('.tools').onclick=e=>{const b=e.target.closest('[data-tool]');if(!b)return;tool=b.dataset.tool;for(const x of document.querySelectorAll('[data-tool]'))x.setAttribute('aria-pressed',x===b);$('hint').textContent=HINT[tool];cv.style.cursor=tool==='sel'?'grab':'crosshair'};
$('bFit').onclick=fit;$('bFov').onclick=e=>{allFov=!allFov;e.currentTarget.setAttribute('aria-pressed',allFov);req()};
$('stList').addEventListener('change',e=>{const id=e.target.dataset.ck;if(!id)return;toggleDone(id,e.target.checked)});
function toggleDone(id,on){const o=Object.assign({},stations.get(id));if(!o.id)return;const u=window.DUL.user||{};if(on){if(o.statut!=='scannee')o.avant=o.statut;o.statut='scannee';o.faitLe=Date.now();o.faitPar=u.nom||u.email||''}else{o.statut=o.avant&&o.avant!=='scannee'?o.avant:'validee';o.faitLe=null;o.faitPar=null}o.maj=Date.now();stations.set(id,o);save(o);window.DUL.log&&window.DUL.log(on?'scan':'decoche',`${o.nom} · ${planName(o.plan)}`,o.plan);refresh()}
function planName(id){if(id==='EXT')return'Extérieurs';const l=IDX.find(x=>x.id===id);return l?`Bât. ${l.b} · ${l.nom}`:id}
function avance(){const all=[...stations.values()],by=new Map();for(const s of all){const r=by.get(s.plan)||[0,0];r[0]++;if(s.statut==='scannee')r[1]++;by.set(s.plan,r)}
 const p=by.get(plan)||[0,0],tot=all.length,done=all.filter(s=>s.statut==='scannee').length,pct=(a,b)=>b?Math.round(a/b*100):0;
 const rows=[...by.entries()].sort((a,b)=>a[0]==='EXT'?-1:b[0]==='EXT'?1:a[0].localeCompare(b[0])).map(([k,v])=>`<tr><td><button data-go="${esc(k)}">${esc(planName(k))}</button></td><td>${v[1]} / ${v[0]}</td></tr>`).join('');
 $('avc').innerHTML=`<div class="avc"><div>Ce plan : <b>${p[1]} / ${p[0]}</b> stations scannées</div><div class="bar"><i style="width:${pct(p[1],p[0])}%;background:var(--sky)"></i></div><div>Tout le lycée : <b>${done} / ${tot}</b> (${pct(done,tot)} %)</div><div class="bar"><i style="width:${pct(done,tot)}%;background:var(--sky)"></i></div>${rows?`<details><summary>Détail par plan</summary><table>${rows}</table></details>`:''}</div>`}
$('avc').onclick=e=>{const b=e.target.closest('[data-go]');if(b)goPlan(b.dataset.go)};
$('stList').onclick=e=>{if(e.target.closest('.ck'))return;const b=e.target.closest('[data-id]');if(!b)return;const s=stations.get(b.dataset.id);if(s.id!==selId)AN={id:s.id,t0:performance.now()};selId=s.id;view.cx=s.x;view.cy=s.y;refresh()};
let delT=0;
$('bDelAll').onclick=()=>{const st=planStations(),b=$('bDelAll');if(!st.length){$('csvMsg').textContent='Aucune station sur ce plan.';return}
 if(!b.dataset.arm){b.dataset.arm='1';b.textContent=`Confirmer : supprimer les ${st.length} stations de ce plan`;clearTimeout(delT);delT=setTimeout(()=>{delete b.dataset.arm;b.textContent='Supprimer toutes les stations du plan'},5000);return}
 clearTimeout(delT);delete b.dataset.arm;b.textContent='Supprimer toutes les stations du plan';
 for(const s of st){stations.delete(s.id);save(s)}
 if(CHEM.has(plan)){CHEM.delete(plan);try{const o={};for(const[k,v]of CHEM)o[k]=v;localStorage.setItem('x9chem',JSON.stringify(o))}catch(e){}if(db)db.doc('chemins/'+plan).delete().catch(()=>{})}
 window.DUL.log&&window.DUL.log('suppr',`${st.length} stations supprimées · ${planName(plan)}`,plan);
 selId=null;invalidate();refresh();$('csvMsg').textContent=`${st.length} stations supprimées sur ce plan.`};
$('bRenum').onclick=()=>{const st=orderPath(planStations());st.forEach((s,i)=>{const o=Object.assign({},s,{nom:'S'+String(i+1).padStart(2,'0'),ordre:i+1,maj:Date.now()});stations.set(o.id,o);save(o)});invalidate();refresh()};
$('bCsv').onclick=async()=>{const rows=[['Station','Plan','X','Y','Hauteur_m','Statut','Campagne','Note']];
 for(const s of[...stations.values()].sort((a,b)=>a.plan.localeCompare(b.plan)||(a.ordre||0)-(b.ordre||0)))rows.push([s.nom,s.plan,(s.x+OX).toFixed(3),(s.y+OY).toFixed(3),s.h??S.h,LBL[s.statut]||s.statut,s.campagne||'',s.note||'']);
 const csv=rows.map(r=>r.map(c=>/[;"\n]/.test(String(c))?'"'+String(c).replace(/"/g,'""')+'"':c).join(';')).join('\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='stations_scan_X9_lycee_DUL.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);$('csvMsg').textContent='Fichier téléchargé.';return}catch(e){}
 try{await navigator.clipboard.writeText(csv);$('csvMsg').textContent='Téléchargement indisponible ici : le CSV est copié dans le presse-papiers.'}catch(e){$('csvMsg').textContent='Export impossible dans cette vue.'}};

// ---------- interactions ----------
let drag=null;const ptr=new Map();
function hitStation(px,py){let best=null,bd=18;for(const s of planStations()){const d=Math.hypot(X(s.x)-px,Y(s.y)-py);if(d<bd){bd=d;best=s}}return best}
function ghosts(){const out=[];if(cur.ext){for(const s of stations.values())if(s.plan!=='EXT')out.push(Object.assign({g:s.plan},s))}else{const b=plan[0],n=+plan.split('-N')[1];for(const s of stations.values()){if(s.plan===plan||s.plan[0]!==b)continue;const m=+s.plan.split('-N')[1];if(Math.abs(m-n)===1)out.push(Object.assign({g:m>n?'+1':'−1'},s))}}return out}
function hitGhost(px,py){if(!showVois)return null;let best=null,bd=12;for(const s of ghosts()){const d=Math.hypot(X(s.x)-px,Y(s.y)-py);if(d<bd){bd=d;best=s}}return best}
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;ptr.set(e.pointerId,{x:px,y:py});
 if(ptr.size===2){const[a,b]=[...ptr.values()];drag={pinch:Math.hypot(a.x-b.x,a.y-b.y),k:view.k};return}
 if(tool==='zone'){drag={zone:{x0:px,y0:py,x1:px,y1:py}};return}
 const s=hitStation(px,py);
 if(!s&&tool==='sel'){const g=hitGhost(px,py);if(g){const id=g.id;goPlan(g.plan).then(()=>{selId=id;const t=stations.get(id);if(t){view.cx=t.x;view.cy=t.y}showTab('sta');refresh()});return}}
 // Une station ne se déplace que si elle est déjà sélectionnée et maintenue 0,3 s : sinon le geste déplace la vue
 if(s&&tool!=='zone'&&s.id===selId){drag={st:s.id,px,py,moved:false,armed:false,pan:1,cx:view.cx,cy:view.cy};drag.tm=setTimeout(()=>{if(drag&&drag.st===s.id&&!drag.panning){drag.armed=true;cv.style.cursor='move';$('hint').textContent='Station prête à être déplacée : faites-la glisser.'}},300);return}
 if(s&&tool!=='zone'){drag={pan:1,px,py,cx:view.cx,cy:view.cy,moved:false,tap:s.id};return}
 drag={pan:1,px,py,cx:view.cx,cy:view.cy,moved:false}});
cv.addEventListener('pointermove',e=>{if(!drag)return;const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;if(ptr.has(e.pointerId))ptr.set(e.pointerId,{x:px,y:py});
 if(drag.pinch&&ptr.size===2){const[a,b]=[...ptr.values()];view.k=Math.max(0.3,Math.min(200,drag.k*Math.hypot(a.x-b.x,a.y-b.y)/drag.pinch));req();return}
 if(drag.zone){drag.zone.x1=px;drag.zone.y1=py;req();return}
 if(drag.st&&!drag.armed){if(Math.hypot(px-drag.px,py-drag.py)>4){clearTimeout(drag.tm);drag.panning=true;drag.st=null;drag.moved=true}else return}
 if(drag.st){if(Math.hypot(px-drag.px,py-drag.py)>4)drag.moved=true;if(drag.moved){const o=Object.assign({},stations.get(drag.st));o.x=+wx(px).toFixed(2);o.y=+wy(py).toFixed(2);stations.set(o.id,o);drag.o=o;covDirty=true;req()}return}
 if(drag.pan){if(Math.hypot(px-drag.px,py-drag.py)>3)drag.moved=true;view.cx=drag.cx-(px-drag.px)/view.k;view.cy=drag.cy+(py-drag.py)/view.k;req()}});
function up(e){ptr.delete(e.pointerId);if(!drag)return;const d=drag;drag=null;clearTimeout(d.tm);if(d.armed){cv.style.cursor=tool==='sel'?'grab':'crosshair';$('hint').textContent=HINT[tool]}const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
 if(d.pinch)return;
 if(d.zone){const a=d.zone;if(Math.hypot(a.x1-a.x0,a.y1-a.y0)<6)delete zone[plan];else zone[plan]={x0:wx(Math.min(a.x0,a.x1)),x1:wx(Math.max(a.x0,a.x1)),y0:wy(Math.max(a.y0,a.y1)),y1:wy(Math.min(a.y0,a.y1))};persistLocal();covDirty=true;refresh();return}
 if(d.st){if(d.moved&&d.o){d.o.maj=Date.now();save(d.o);invalidate()}select(d.st);return}
 if(d.pan&&!d.moved&&d.tap){select(d.tap);return}
 if(d.pan&&!d.moved){if(tool==='add'){const x=wx(px),y=wy(py);let n='';if(!cur.area(x,y))n='Hors zone libre du plan : vérifier l\u2019accès.';else{for(let a=0;a<8;a++){const t=a*Math.PI/4;if(G0.ray(cur.G,x,y,Math.cos(t),Math.sin(t),0.35)<0.34){n='Trop près d\u2019un mur : décaler la station d\u2019au moins 40 cm.';break}}}const s=addStation(x,y,{note:n});select(s.id)}else{selId=null;refresh()}}}
cv.addEventListener('pointerup',up);
cv.addEventListener('dblclick',e=>{if(!cur||!cur.ext)return;const r=cv.getBoundingClientRect(),x=wx(e.clientX-r.left),y=wy(e.clientY-r.top);if(!SITE.fp.some(p=>inPoly(p,x,y)))return;let best=null,bd=80;for(const t of SITE.lab){if(!/^[A-L]$/.test(t[2])||t[3]<2)continue;const d=Math.hypot(t[0]-x,t[1]-y);if(d<bd&&IDX.some(l=>l.b===t[2])){bd=d;best=t[2]}}if(best)goPlan(defaultLevel(best))});
addEventListener('keydown',e=>{if(!$('pg-plan')||$('pg-plan').hidden)return;if(/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName))return;if(e.key==='PageUp'){e.preventDefault();step(1)}if(e.key==='PageDown'){e.preventDefault();step(-1)}if(e.key==='Home'){e.preventDefault();goPlan('EXT')}});cv.addEventListener('pointercancel',e=>{ptr.delete(e.pointerId);if(drag)clearTimeout(drag.tm);drag=null});
cv.addEventListener('wheel',e=>{e.preventDefault();const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,x=wx(px),y=wy(py);view.k=Math.max(0.3,Math.min(200,view.k*Math.exp(-e.deltaY*0.0015)));view.cx=x-(px-W/2)/view.k;view.cy=y+(py-H/2)/view.k;req()},{passive:false});
cv.addEventListener('keydown',e=>{if((e.key==='Delete'||e.key==='Backspace')&&selId){e.preventDefault();delSel()}if(e.key==='Escape'){selId=null;refresh()}const m={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(m){e.preventDefault();view.cx+=m[0]*60/view.k;view.cy+=m[1]*60/view.k;req()}if(e.key==='+'||e.key==='='){view.k*=1.25;req()}if(e.key==='-'){view.k/=1.25;req()}});

// ---------- réglages ----------
const KEYS=Object.keys(DEF);
function fillSettings(){for(const id of['s_profExt','s_profInt']){const el=$(id);if(!el.options.length)el.innerHTML=Object.entries(PROF).map(([k,p])=>`<option value="${k}">${p.n}</option>`).join('')}
 const pe=PROF[S.profExt]||PROF.std2,pi=PROF[S.profInt]||PROF.std2;$('profInfo').textContent=`Extérieur : ${Math.floor(pe.t/60)} min ${String(pe.t%60).padStart(2,'0')} par scan, ${pe.s} mm à 10 m (${Math.round(pe.s*3.5)} mm à 35 m). Intérieur : ${Math.floor(pi.t/60)} min ${String(pi.t%60).padStart(2,'0')}, ${pi.s} mm à 10 m.`;
 for(const k of KEYS){const el=$('s_'+k);if(el&&document.activeElement!==el)el.value=S[k]}}
$('p-reg').addEventListener('change',e=>{const k=e.target.id.replace('s_','');if(!(k in DEF))return;S[k]=typeof DEF[k]==='number'?(+e.target.value||DEF[k]):e.target.value;
 if(k==='modele'){const m=MAXR[S.modele];if(S.rExt>m)S.rExt=m;if(S.rInt>m)S.rInt=m;fillSettings()}
 saveS();fillSettings();if(k==='clot'||k==='arbr'){if(plan==='EXT')build();renderPlanChips()}invalidate(true);refresh()});

// ---------- cheminement ----------
const CHEM=new Map();let showChem=true,showVois=true;
try{const c=JSON.parse(localStorage.getItem('x9chem')||'{}');for(const k in c)CHEM.set(k,c[k])}catch(e){}
const sig=st=>st.map(s=>s.id+':'+s.x+':'+s.y).sort().join('|');
function chemInfo(){const ch=CHEM.get(plan),el=$('chemMsg');if(!el)return;if(!ch){el.textContent='';return}
 const st=planStations(),old=ch.sig!==sig(st),min=ch.dist/0.8/60;
 el.textContent=`Trajet à pied : ${Math.round(ch.dist)} m, environ ${Math.max(1,Math.round(min))} min de marche avec le scanner.`+(ch.unr?` ${ch.unr} liaison(s) sans passage trouvé, tracée(s) en pointillés roses : passage à vérifier sur place (cour fermée, traversée de bâtiment).`:'')+(old?' Les stations ont changé depuis le calcul : relancez-le.':'')}
function walkGrid(){
 const ext=cur.ext;let b;if(ext)b=SITE.zone.slice();else{const l=IDX.find(i=>i.id===plan).bbox;b=[l[0]-2,l[1]-2,l[2]+2,l[3]+2]}
 const cs=ext?0.6:0.2,nx=Math.ceil((b[2]-b[0])/cs),ny=Math.ceil((b[3]-b[1])/cs),g=new Uint8Array(nx*ny);
 const fill=(poly,val)=>{for(let cy=0;cy<ny;cy++){const y=b[1]+(cy+.5)*cs,xs=[];for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2){const yi=poly[i+1],yj=poly[j+1];if((yi>y)!=(yj>y))xs.push(poly[i]+(y-yi)/(yj-yi)*(poly[j]-poly[i]))}xs.sort((p,q)=>p-q);for(let k=0;k+1<xs.length;k+=2){const c0=Math.max(0,Math.ceil((xs[k]-b[0])/cs-.5)),c1=Math.min(nx-1,Math.floor((xs[k+1]-b[0])/cs-.5));for(let cx=c0;cx<=c1;cx++)g[cy*nx+cx]=val}}};
 if(ext)for(const p of SITE.fp)fill(p,1);else{g.fill(1);for(const p of cur_polys||[])fill(p,0)}
 const seg=ext?SITE.bati:LV[plan].w,r=ext?0.35:0.15,rr=Math.ceil(r/cs);
 for(let i=0;i<seg.length;i+=4){const L=Math.hypot(seg[i+2]-seg[i],seg[i+3]-seg[i+1]),n=Math.max(1,Math.ceil(L/(cs/2)));for(let t=0;t<=n;t++){const x=seg[i]+(seg[i+2]-seg[i])*t/n,y=seg[i+1]+(seg[i+3]-seg[i+1])*t/n,cx=Math.floor((x-b[0])/cs),cy=Math.floor((y-b[1])/cs);
  for(let dy=-rr;dy<=rr;dy++)for(let dx=-rr;dx<=rr;dx++){if(Math.hypot(dx,dy)*cs>r+cs*0.5)continue;const X2=cx+dx,Y2=cy+dy;if(X2>=0&&Y2>=0&&X2<nx&&Y2<ny)g[Y2*nx+X2]=1}}}
 return{g,nx,ny,x0:b[0],y0:b[1],cs}}
let wkc=null;
$('bChem').onclick=()=>{
 if(wkc){wkc.terminate();wkc=null;$('bChem').textContent='Calculer le cheminement';$('chemMsg').textContent='Calcul arrêté.';return}
 const st=planStations();if(st.length<2){$('chemMsg').textContent='Il faut au moins deux stations sur ce plan.';return}
 let start=Math.max(0,st.findIndex(s=>s.id===selId));
 const G=walkGrid(),pts=Float64Array.from(st.flatMap(s=>[s.x,s.y]));
 const url=URL.createObjectURL(new Blob([WSRC],{type:'text/javascript'}));try{wkc=new Worker(url)}catch(e){$('chemMsg').textContent='Calcul indisponible dans cette vue.';return}
 $('bChem').textContent='Arrêter';$('chemMsg').textContent='Calcul des trajets entre '+st.length+' stations…';
 wkc.onmessage=e=>{const m=e.data;if(m.p!=null){$('chemMsg').textContent=`Calcul des trajets… ${Math.round(m.p*100)} %`;return}
  if(m.chem){wkc.terminate();wkc=null;URL.revokeObjectURL(url);$('bChem').textContent='Calculer le cheminement';
   const ord=m.chem.ord.map(i=>st[i]);ord.forEach((s,i)=>{const o=Object.assign({},stations.get(s.id),{ordre:i+1,nom:'S'+String(i+1).padStart(2,'0'),maj:Date.now()});stations.set(o.id,o);save(o)});
   const ch={plan,ids:ord.map(s=>s.id),legs:m.chem.legs,bad:m.chem.bad,dist:m.chem.dist,unr:m.chem.unr,sig:sig(planStations()),maj:Date.now()};CHEM.set(plan,ch);showChem=true;$('bChemV').setAttribute('aria-pressed','true');
   saveChem(ch);invalidate();refresh()}};
 wkc.onerror=()=>{$('chemMsg').textContent='Le calcul a échoué.';$('bChem').textContent='Calculer le cheminement';wkc=null};
 wkc.postMessage({type:'path',g:G.g,nx:G.nx,ny:G.ny,x0:G.x0,y0:G.y0,cs:G.cs,pts,start});
};
function saveChem(ch){try{const o={};for(const[k,v]of CHEM)o[k]=v;localStorage.setItem('x9chem',JSON.stringify(o))}catch(e){}if(db)db.doc('chemins/'+ch.plan).set({ids:ch.ids,legs:ch.legs.map(l=>({p:l})),bad:ch.bad||[],dist:ch.dist,unr:ch.unr,sig:ch.sig,maj:ch.maj}).catch(()=>{})}
$('bChemV').onclick=e=>{showChem=!showChem;e.currentTarget.setAttribute('aria-pressed',showChem);req()};
$('bVois').onclick=e=>{showVois=!showVois;e.currentTarget.setAttribute('aria-pressed',showVois);req()};

// ---------- proposition automatique ----------
function orderPath(st){if(st.length<3)return st;const p=P(),rest=st.slice(),out=[rest.shift()];
 while(rest.length){const a=out[out.length-1];let bi=0,bd=1e9;rest.forEach((b,i)=>{let d=Math.hypot(a.x-b.x,a.y-b.y);if(d>p.link||G0.blocked(cur.G,a.x,a.y,b.x,b.y))d+=1e4;if(d<bd){bd=d;bi=i}});out.push(rest.splice(bi,1)[0])}return out}
let wk=null;
$('bAuto').onclick=()=>{
 if(wk){wk.terminate();wk=null;$('bAuto').textContent='Proposer les stations';$('prog').hidden=true;$('autoMsg').textContent='Calcul arrêté.';return}
 const p=P(),z=zone[plan],sp=cur.ext?S.pExt:S.pInt;
 if(cur.ext&&!z&&sp<4){$('autoMsg').textContent='Sur tout le site, gardez un pas de grille d\u2019au moins 4 m ou tracez une zone.';return}
 // candidats
 let b;if(z)b=[z.x0,z.y0,z.x1,z.y1];else if(cur.ext)b=SITE.zone.slice();else b=IDX.find(l=>l.id===plan).bbox;
 const clear=cur.ext?1.2:0.5,cand=[];
 for(let y=b[1]+sp/2;y<b[3];y+=sp)for(let x=b[0]+sp/2;x<b[2];x+=sp){if(!cur.area(x,y))continue;let ok=true;for(let a=0;a<8&&ok;a++){const t=a*Math.PI/4;if(G0.ray(cur.G,x,y,Math.cos(t),Math.sin(t),clear)<clear-0.01)ok=false}if(ok)cand.push(x,y)}
 if(!cand.length){$('autoMsg').textContent='Aucune position libre dans cette zone.';return}
 const repl=$('cRepl').checked;
 const keep=planStations().filter(s=>!(repl&&s.statut==='proposee'));
 // fiche Trimble : une station à chaque embrasure de porte (portes détectées dans le DWG)
 const doors=[];if(!cur.ext&&S.porte==='1'){const p=LV[plan].p||[];for(let i=0;i<p.length;i+=2){const x=p[i],y=p[i+1];if(z&&(x<z.x0||x>z.x1||y<z.y0||y>z.y1))continue;if(!cur.area(x,y))continue;if(keep.some(s=>Math.hypot(s.x-x,s.y-y)<0.8))continue;doors.push({x,y})}}
 const stairs=[];if(!cur.ext&&S.esc==='1'){const k=LV[plan].k||[];for(let i=0;i<k.length;i+=3){const x=k[i],y=k[i+1];if(z&&(x<z.x0||x>z.x1||y<z.y0||y>z.y1))continue;if(keep.concat(doors).some(s=>Math.hypot(s.x-x,s.y-y)<0.8))continue;stairs.push({x,y,t:k[i+2]})}}
 const mask=zoneMask()||new Uint8Array(cur.nf).fill(1);
 const url=URL.createObjectURL(new Blob([WSRC],{type:'text/javascript'}));
 try{wk=new Worker(url)}catch(e){$('autoMsg').textContent='Calcul en arrière-plan indisponible dans cette vue.';return}
 $('prog').hidden=false;$('prog').firstElementChild.style.width='0';$('bAuto').textContent='Arrêter le calcul';$('autoMsg').textContent=`${doors.length?doors.length+' portes, ':''}${cand.length/2} positions candidates, ${mask.reduce((a,b)=>a+b,0)} points de paroi à couvrir…`;
 wk.onmessage=e=>{const m=e.data;if(m.p!=null)$('prog').firstElementChild.style.width=(m.p*100)+'%';if(m.n)$('autoMsg').textContent=`${m.n} stations, ${Math.round(m.cov*100)} % couvert…`;
  if(m.done){wk.terminate();wk=null;URL.revokeObjectURL(url);$('prog').hidden=true;$('bAuto').textContent='Proposer les stations';
   if(repl)for(const s of planStations())if(s.statut==='proposee'){stations.delete(s.id);save(s)}
   for(const d of doors)addStation(d.x,d.y,{statut:'proposee',auto:true,porte:true,note:'Embrasure de porte (fiche Trimble).'});
   for(const d of stairs)addStation(d.x,d.y,{statut:'proposee',auto:true,esc:d.t,note:d.t?'Escalier : palier intermédiaire, milieu de volée (fiche Trimble).':'Escalier : palier d\u2019étage, début ou fin de volée (fiche Trimble).'});
   let n=doors.length+stairs.length;const added=m.done.map(c=>{n++;return addStation(c.x,c.y,{statut:'proposee',auto:true,note:c.iso?'Station isolée : prévoir des cibles ou un recalage manuel.':c.rel?'Station de liaison entre deux groupes.':''})});
   // ordre de passage + numérotation
   const all=orderPath(planStations());all.forEach((s,i)=>{const o=Object.assign({},stations.get(s.id),{ordre:i+1,nom:'S'+String(i+1).padStart(2,'0')});stations.set(o.id,o);save(o)});
   invalidate();$('autoMsg').textContent=n?`${n} stations proposées${doors.length||stairs.length?' (dont '+doors.length+' aux portes et '+stairs.length+' dans les escaliers)':''}, ${Math.round(m.cov*100)} % des parois couvertes. Passez-les en « validée » une fois vérifiées sur place.`:'Les stations existantes couvrent déjà l\u2019objectif.';refresh()}};
 wk.onerror=()=>{$('autoMsg').textContent='Le calcul a échoué.';$('prog').hidden=true;$('bAuto').textContent='Proposer les stations';wk=null};
 wk.postMessage({seg:cur.obs,F:cur.F,mask,cand:Float64Array.from(cand),exist:keep.map(s=>({x:s.x,y:s.y})).concat(doors,stairs.map(s=>({x:s.x,y:s.y}))),P:p});
};

new ResizeObserver(resize).observe($('stage'));
window.DULENGINE={boot,setPlan:id=>setPlan(id),goPlan,get plan(){return plan},get stations(){return stations},get IDX(){return IDX},get S(){return S},get CHEM(){return CHEM},toggleDone,planName,LVN,BMETA,PROF,prof,tScan,fit,resize,ready:()=>!!SITE};

}
