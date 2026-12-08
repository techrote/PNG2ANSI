/* Structural synthesis: deterministic, bounded and offline. */
(function(scope) {
  "use strict";
  const MODES = Object.freeze({
    structural:{target:"volume",shape:1,noise:1,link:1,region:1},
    "mechanical-ink":{target:"ink",shape:1.25,noise:1.7,link:1.5,region:.55},
    architecture:{target:"linework",shape:1.65,noise:2.1,link:1.9,region:.8},
    "bbs-illustration":{target:"bands",shape:.85,noise:1.2,link:1.1,region:1.5},
    organic:{target:"organic",shape:.75,noise:1.25,link:.85,region:1.2},
    silhouette:{target:"silhouette",shape:1.4,noise:2.2,link:1.5,region:1.7},
    "restrained-photo":{target:"photo",shape:.3,noise:.65,link:.55,region:.6},
    geometric:{target:"geometric",shape:1.25,noise:1.55,link:1.3,region:1.7}
  });
  const DEFAULTS=Object.freeze({mode:"structural",structure:.75,coherence:.55,abstraction:.3,continuity:.65,palette_size:8,texture:.25,detail:1,passes:2,candidates:6,region_size:6,reference_bias:.1});
  const CHANNEL=[.26,.55,.19],SHORTLIST=16,COARSE_SHORTLIST=48,EDGE_VALUES=48;
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const now=()=>typeof performance!=="undefined"?performance.now():Date.now();
  const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
  function settings(config) {
    if(!config?.canvas||!config.synthesis)throw new Error("Structural synthesis needs a schema-v3 synthesis configuration");
    const s={...DEFAULTS,...config.synthesis};
    if(!Object.hasOwn(MODES,s.mode))throw new Error("Unknown synthesis mode");
    const limits={structure:[0,2],coherence:[0,2],abstraction:[0,1],continuity:[0,2],palette_size:[2,16,1],texture:[0,1],detail:[0,2],passes:[0,6,1],candidates:[2,12,1],region_size:[2,16,1],reference_bias:[0,1]};
    for(const [key,[lo,hi,integer]] of Object.entries(limits))if(!Number.isFinite(s[key])||s[key]<lo||s[key]>hi||(integer&&!Number.isInteger(s[key])))throw new Error(`Invalid synthesis.${key}`);
    for(const [key,hi] of [["columns",512],["rows",512],["sample_width",16],["sample_height",32],["cell_width",32],["cell_height",64]])if(!Number.isInteger(config.canvas[key])||config.canvas[key]<1||config.canvas[key]>hi)throw new Error(`Invalid canvas.${key}`);
    return s;
  }
  /** Conservative bounded sample/colour evaluation units, not exact CPU instructions. */
  function estimate(config,glyphCount) {
    const s=settings(config),c=config.canvas,C=c.columns*c.rows,N=c.sample_width*c.sample_height,P=C*N,G=glyphCount,K=s.candidates,Q=Math.min(SHORTLIST,G);
    if(!Number.isInteger(G)||G<1||G>224)throw new Error("Glyph count must be between 1 and 224");
    const colourSynthesis=!["mechanical-ink","architecture"].includes(s.mode);
    const NC=Math.ceil(c.sample_width/2)*Math.ceil(c.sample_height/2),CQ=Math.min(COARSE_SHORTLIST,G),regions=Math.ceil(c.columns/s.region_size)*Math.ceil(c.rows/s.region_size);
    const structure=scope.PNG2ANSIStructure?.estimate?.(config,G)||{workUnits:P*120+C*400+G*(c.cell_width*c.cell_height*44+N*6+384),memoryBytes:P*48+C*448+G*266+regions*16+4096};
    const fullQuota=G<=COARSE_SHORTLIST?C:Math.floor(C*Math.min(.5,s.detail*.25));
    const fullPerCell=G*(N*3+SHORTLIST+12);
    const coarsePerCell=G*(NC*3+12+2*Math.ceil(Math.log2(Math.max(2,CQ))))+CQ*(N*3+SHORTLIST+12);
    // Optional full-search protection cannot make this estimate smaller on tiny grids,
    // where doing the coarse stage can actually cost more than a direct fine search.
    const search=G<=COARSE_SHORTLIST?C*fullPerCell:C*coarsePerCell+fullQuota*Math.max(0,fullPerCell-coarsePerCell);
    const work={
      structure:structure.workUnits,
      sharedPortEndpoints:s.mode==="architecture"?C*2*32+C*K*16*6+C*K*2:0,
      sharedPorts:s.mode==="architecture"?C*(K+1)*16*6+(C*K*4*s.passes+C*2*(s.passes+1))*16:0,
      target:P*16+C*6*(c.sample_width+c.sample_height+8),
      palette:P*16*3+P*3+C*16*3+regions*((colourSynthesis?16*92*22:0)+16*16*(s.palette_size+4)+4*20),
      nativeDetail:G*(c.cell_width*c.cell_height*8+104),
      multiscale:P*6+G*N*2+C*Math.ceil(Math.log2(Math.max(2,C))),
      search,
      candidates:C*Q*(s.palette_size*15+2*12+(colourSynthesis?4:2)*52+K*3),
      boundaries:C*K*EDGE_VALUES*3,
      refinement:C*K*4*s.passes*30,
      objective:C*2*(s.passes+1)*30
    };
    // Float arrays, JS region palettes and sort indices are included conservatively.
    // The caller additionally budgets decoded input, masks, preprocessing and export.
    const memoryBytes=Math.ceil(structure.memoryBytes+P*12+C*(EDGE_VALUES*4+24+NC*12+24+K*(2+1+1+8+EDGE_VALUES*4+3*4+4))+regions*1120+G*(N*4+NC*4+128)+(s.mode==="architecture"?C*(K+1)*16*4:0)+131072);
    return {workUnits:Math.ceil(Object.values(work).reduce((a,b)=>a+b,0)),memoryBytes,breakdown:work};
  }
  function paletteVectors(palette) {
    if(!Array.isArray(palette)||palette.length!==16||palette.some(rgb=>!Array.isArray(rgb)||rgb.length!==3||rgb.some(x=>!Number.isFinite(x)||x<0||x>255)))throw new Error("Synthesis requires the classic sixteen-colour RGB palette");
    return palette.map(rgb=>rgb.map(x=>x/255));
  }
  const distance=(a,b)=>CHANNEL[0]*(a[0]-b[0])**2+CHANNEL[1]*(a[1]-b[1])**2+CHANNEL[2]*(a[2]-b[2])**2;
  function threshold(values) {
    const hist=new Uint32Array(64);let sum=0;
    for(const v of values){const q=Math.min(63,Math.floor(clamp(v)*64));hist[q]++;sum+=q;}
    let left=0,leftSum=0,best=-1,at=31;
    for(let q=0;q<63;q++){left+=hist[q];leftSum+=q*hist[q];const right=values.length-left;if(!left||!right)continue;const delta=leftSum/left-(sum-leftSum)/right,score=left*right*delta*delta;if(score>best){best=score;at=q;}}
    return(at+1)/64;
  }
  function makeTarget(source,analysis,config,s) {
    const c=config.canvas,target=new Float32Array(source.width*source.height*3),model=MODES[s.mode],cut=model.target==="silhouette"?threshold(analysis.smooth):.5;
    for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++){
      const i=y*source.width+x,cell=Math.floor(y/c.sample_height)*c.columns+Math.floor(x/c.sample_width),p=i*4,q=i*3;
      const r=source.pixels[p]/255,g=source.pixels[p+1]/255,b=source.pixels[p+2]/255,L=analysis.luma[i],S=analysis.smooth[i],E=analysis.edge[i],sal=analysis.salience[cell],coh=analysis.coherence[cell],detail=Math.abs(analysis.detail[i]);
      const protect=clamp(E*(3+s.detail*3)),quiet=(1-protect)*s.abstraction;
      let luminance=L+(S-L)*quiet,colour=1;
      if(model.target==="photo")luminance=L+(S-L)*quiet*.75;
      else if(model.target==="volume")luminance=L+(S-L)*Math.min(1,quiet*(1.2+(1-s.texture)*.7));
      else if(model.target==="organic")luminance=S+(L-S)*clamp(.3+s.texture*.7+protect*.6)+.055*s.structure*E;
      else if(model.target==="bands"){
        const levels=Math.max(3,Math.round(7-4*s.abstraction+s.detail)),band=Math.round(luminance*(levels-1))/(levels-1);
        luminance=band-.12*s.structure*E*(1-band);colour=1.13;
      }else if(model.target==="geometric"){
        const mean=luma(analysis.mean[cell*3],analysis.mean[cell*3+1],analysis.mean[cell*3+2]),blend=quiet*.8,levels=Math.max(3,Math.round(6-s.abstraction*3));
        luminance=Math.round((luminance*(1-blend)+mean*blend)*(levels-1))/(levels-1);colour=.9;
      }else if(model.target==="silhouette"){
        const width=.02+(1-s.abstraction)*.045,t=clamp((luminance-cut)/width+.5);luminance=t*t*(3-2*t);colour=.08+s.texture*.18;
      }else{
        const mx=Math.max(r,g,b),mn=Math.min(r,g,b),sat=(mx-mn)/Math.max(mx,.001),inkMode=model.target==="ink",gain=(inkMode?5.8:7.5)*(.65+.45*s.structure);
        // Normalized edge is confidence, not contrast: using it as ink amplitude
        // turns a smooth ramp into a white sheet. Recover physical gradient contrast.
        const rawEdge=Math.sqrt(analysis.tensorXX[i]+analysis.tensorYY[i])*Math.sqrt(c.cell_width/c.sample_width*c.cell_height/c.sample_height);
        const contourSupport=inkMode?1:.35+.65*(analysis.contour[i]>0?1:0),textureDamp=1/(1+analysis.texture[cell]*(1-s.texture)*4*(1-coh)*(1-.5*analysis.corner[cell]));
        let ink=clamp(rawEdge*gain*contourSupport*(inkMode?1:.35+.65*coh)*textureDamp+detail*s.texture*(inkMode?1.8:.65)+(inkMode?sat*L*.27:0)-(.025+s.abstraction*.065));
        if(!inkMode)ink=Math.max(ink,.13*(1-s.abstraction)*L*(.25+sal));
        const mix=(inkMode?.35:.12)*sat;
        for(let k=0;k<3;k++)target[q+k]=clamp(ink*(1-mix+mix*source.pixels[p+k]/255/Math.max(mx,.001)));
        continue;
      }
      const ratio=luminance/Math.max(L,.03);
      for(let k=0;k<3;k++)target[q+k]=clamp(luminance+(source.pixels[p+k]/255-L)*Math.min(ratio,2.5)*colour);
    }
    return{pixels:target,threshold:cut};
  }
  function regionPalettes(target,analysis,config,s,palette) {
    const c=config.canvas,rw=Math.ceil(c.columns/s.region_size),rh=Math.ceil(c.rows/s.region_size),R=rw*rh,hist=new Float64Array(R*16),centroids=new Float64Array(R*16*3),index=new Uint32Array(c.columns*c.rows),means=new Float64Array(R*3),samples=new Uint32Array(R);
    for(let y=0;y<c.rows;y++)for(let x=0;x<c.columns;x++)index[y*c.columns+x]=Math.floor(y/s.region_size)*rw+Math.floor(x/s.region_size);
    const W=c.columns*c.sample_width;
    for(let y=0;y<c.rows*c.sample_height;y++)for(let x=0;x<W;x++){
      const cell=Math.floor(y/c.sample_height)*c.columns+Math.floor(x/c.sample_width),region=index[cell],at=(y*W+x)*3;
      const r=target[at],g=target[at+1],b=target[at+2];let best=Infinity,id=0;
      for(let k=0;k<16;k++){const col=palette[k],e=CHANNEL[0]*(r-col[0])**2+CHANNEL[1]*(g-col[1])**2+CHANNEL[2]*(b-col[2])**2;if(e<best){best=e;id=k;}}
      const weight=1+.75*analysis.salience[cell],bin=region*16+id;hist[bin]+=weight;centroids[bin*3]+=weight*r;centroids[bin*3+1]+=weight*g;centroids[bin*3+2]+=weight*b;means[region*3]+=r;means[region*3+1]+=g;means[region*3+2]+=b;samples[region]++;
    }
    for(let r=0;r<R;r++)for(let k=0;k<3;k++)means[r*3+k]/=Math.max(1,samples[r]);
    // A dark green or warm brown can quantize to gray at every pixel even though
    // a legal two-colour mixture retains its hue. Preserve the actual centroid
    // behind each nearest-colour bin and use bounded segment fits as palette support.
    // Neutral bins keep their flat support: no complementary-colour noise is seeded.
    const ink=["mechanical-ink","architecture"].includes(s.mode),mixtureHist=new Float64Array(hist),toneBackgrounds=new Int8Array(R*16);toneBackgrounds.fill(-1);
    for(let bin=0;bin<R*16;bin++)if(hist[bin]>0&&!ink){
      const mean=[centroids[bin*3]/hist[bin],centroids[bin*3+1]/hist[bin],centroids[bin*3+2]/hist[bin]],lum=luma(...mean),chroma=mean.map(v=>v-lum);
      let power=0;for(let k=0;k<3;k++){power+=CHANNEL[k]*chroma[k]*chroma[k];centroids[bin*3+k]=mean[k];}
      const support=clamp((power-.00015)/.0015);if(support===0)continue;
      let flat=Infinity;for(const colour of palette)flat=Math.min(flat,distance(mean,colour));
      let best=flat,bestFg=-1,bestBg=-1,bestAlpha=0;
      for(let bg=0;bg<8;bg++)for(let fg=bg+1;fg<16;fg++){
        const b=palette[bg],f=palette[fg],delta=f.map((v,k)=>v-b[k]);let norm=0,projection=0;
        for(let k=0;k<3;k++){norm+=CHANNEL[k]*delta[k]*delta[k];projection+=CHANNEL[k]*(mean[k]-b[k])*delta[k];}
        const alpha=clamp(projection/Math.max(norm,1e-12));let error=0,axis=0,colourPower=0;const deltaLum=luma(...delta);
        for(let k=0;k<3;k++){error+=CHANNEL[k]*(mean[k]-b[k]-alpha*delta[k])**2;const dc=delta[k]-deltaLum;axis+=CHANNEL[k]*dc*chroma[k];colourPower+=CHANNEL[k]*dc*dc;}
        const offAxis=Math.max(0,colourPower-axis*axis/Math.max(power,1e-12));
        error+=.025*alpha*(1-alpha)*offAxis;
        if(error<best-1e-12){best=error;bestFg=fg;bestBg=bg;bestAlpha=alpha;}
      }
      if(bestFg<0||flat-best<1e-6)continue;
      toneBackgrounds[bin]=bestBg;
      const amount=hist[bin]*support*clamp((flat-best)/Math.max(flat,1e-12)),base=Math.floor(bin/16)*16;
      mixtureHist[bin]-=amount;mixtureHist[base+bestFg]+=amount*bestAlpha;mixtureHist[base+bestBg]+=amount*(1-bestAlpha);
    }
    const blended=new Float64Array(mixtureHist),matrix=palette.map(a=>palette.map(b=>distance(a,b))),palettes=[];
    // Adjacent regions with similar source colours share a small amount of histogram
    // support; unlike a fixed tile palette, this avoids gratuitous seams in flat fields.
    for(let region=0;region<R;region++){
      const x=region%rw,y=Math.floor(region/rw),neighbours=[];
      if(x)neighbours.push(region-1);if(x+1<rw)neighbours.push(region+1);if(y)neighbours.push(region-rw);if(y+1<rh)neighbours.push(region+rw);
      for(const other of neighbours){let diff=0;for(let k=0;k<3;k++)diff+=CHANNEL[k]*(means[region*3+k]-means[other*3+k])**2;
        const influence=.18*s.coherence/(1+diff*80)*samples[region]/Math.max(1,samples[other]);
        for(let p=0;p<16;p++)blended[region*16+p]+=influence*mixtureHist[other*16+p];
      }
    }
    for(let region=0;region<R;region++){
      const allowed=[],remaining=new Float64Array(16);let first=0,best=Infinity;
      if(!ink)for(let k=0;k<8;k++){let error=0;for(let p=0;p<16;p++)error+=blended[region*16+p]*matrix[p][k];if(error<best){best=error;first=k;}}
      allowed.push(first);for(let p=0;p<16;p++)remaining[p]=matrix[p][first];
      while(allowed.length<s.palette_size){let next=-1,gain=-1;
        for(let k=0;k<16;k++){if(allowed.includes(k))continue;let reduction=0;for(let p=0;p<16;p++)reduction+=blended[region*16+p]*Math.max(0,remaining[p]-matrix[p][k]);if(reduction>gain){gain=reduction;next=k;}}
        if(next<0||gain<=1e-12)break;allowed.push(next);for(let p=0;p<16;p++)remaining[p]=Math.min(remaining[p],matrix[p][next]);
      }
      allowed.sort((a,b)=>a-b);palettes.push(allowed);
    }
    return{palettes,index,columns:rw,rows:rh,toneBackgrounds,centroids,support:hist};
  }
  function targetFeatures(target,config) {
    const c=config.canvas,W=c.columns*c.sample_width,C=c.columns*c.rows,means=new Float32Array(C*3),edges=new Float32Array(C*EDGE_VALUES);
    // Same fractional face-bin integration as the glyph descriptors. Sampling
    // only bin centres aliases thin border patterns when samples exceed four.
    const read=(cx,cy,side,bin,k)=>{
      const length=side<2?c.sample_height:c.sample_width,start=bin*length/4,end=(bin+1)*length/4;let total=0;
      for(let i=Math.floor(start);i<Math.ceil(end);i++){
        const weight=Math.min(end,i+1)-Math.max(start,i),x=side===0?0:side===1?c.sample_width-1:i,y=side===2?0:side===3?c.sample_height-1:i;
        total+=target[((cy*c.sample_height+y)*W+cx*c.sample_width+x)*3+k]*weight;
      }
      return total/(end-start);
    };
    for(let cell=0;cell<C;cell++){
      const cx=cell%c.columns,cy=Math.floor(cell/c.columns),N=c.sample_width*c.sample_height;
      for(let y=0;y<c.sample_height;y++)for(let x=0;x<c.sample_width;x++){const at=((cy*c.sample_height+y)*W+cx*c.sample_width+x)*3;for(let k=0;k<3;k++)means[cell*3+k]+=target[at+k]/N;}
      for(let bin=0;bin<4;bin++)for(let k=0;k<3;k++){
        const at=cell*EDGE_VALUES+bin*3+k;
        edges[at]=read(cx,cy,0,bin,k);edges[at+12]=read(cx,cy,1,bin,k);edges[at+24]=read(cx,cy,2,bin,k);edges[at+36]=read(cx,cy,3,bin,k);
      }
    }
    return{means,edges};
  }
  function nearestTwo(r,g,b,allowed,palette) {
    let first=-1,second=-1,e1=Infinity,e2=Infinity;
    for(const index of allowed){const p=palette[index],e=CHANNEL[0]*(r-p[0])**2+CHANNEL[1]*(g-p[1])**2+CHANNEL[2]*(b-p[2])**2;
      if(e<e1){second=first;e2=e1;first=index;e1=e;}else if(e<e2){second=index;e2=e;}}
    return second<0?[first]:[first,second];
  }
  /** Stable bounded max heap: low-error glyphs survive without a G×Q insertion loop. */
  function coarseBest(scores,codes,limit) {
    const glyphs=new Uint16Array(limit),values=new Float64Array(limit);let used=0;
    const worse=(score,g,at)=>score>values[at]||(score===values[at]&&codes[g]>codes[glyphs[at]]);
    for(let g=0;g<scores.length;g++){
      const score=scores[g];
      if(used<limit){let i=used++;while(i>0){const parent=(i-1)>>1;if(!worse(score,g,parent))break;glyphs[i]=glyphs[parent];values[i]=values[parent];i=parent;}glyphs[i]=g;values[i]=score;}
      else if(!worse(score,g,0)){
        let i=0;while(i*2+1<used){let child=i*2+1;if(child+1<used&&worse(values[child+1],glyphs[child+1],child))child++;if(!(values[child]>score||(values[child]===score&&codes[glyphs[child]]>codes[g])))break;glyphs[i]=glyphs[child];values[i]=values[child];i=child;}glyphs[i]=g;values[i]=score;
      }
    }
    return[...glyphs.slice(0,used)].sort((a,b)=>scores[a]-scores[b]||codes[a]-codes[b]);
  }
  function multiscale(target,masks,config,s) {
    const c=config.canvas,C=c.columns*c.rows,G=masks.codes.length,sw=Math.ceil(c.sample_width/2),sh=Math.ceil(c.sample_height/2),N=sw*sh,values=new Float32Array(C*N*3),coarseMasks=Array.from({length:G},()=>new Float32Array(N)),mean=new Float64Array(G),energy=new Float64Array(G),loss=new Float32Array(C),full=new Uint8Array(C),groups=[];
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const group=[];for(let yy=y*2;yy<Math.min(c.sample_height,y*2+2);yy++)for(let xx=x*2;xx<Math.min(c.sample_width,x*2+2);xx++)group.push(yy*c.sample_width+xx);groups.push(group);}
    for(let g=0;g<G;g++)for(let q=0;q<N;q++){let v=0;for(const i of groups[q])v+=masks.low[g][i];v/=groups[q].length;coarseMasks[g][q]=v;mean[g]+=v/N;energy[g]+=v*v;}
    for(let cell=0;cell<C;cell++){
      const cx=cell%c.columns,cy=Math.floor(cell/c.columns);let lost=0;
      for(let q=0;q<N;q++)for(let k=0;k<3;k++){
        let sum=0,square=0;for(const i of groups[q]){const at=((cy*c.sample_height+Math.floor(i/c.sample_width))*c.columns*c.sample_width+cx*c.sample_width+i%c.sample_width)*3+k,v=target[at];sum+=v;square+=v*v;}
        const v=sum/groups[q].length;values[(cell*N+q)*3+k]=v;lost+=CHANNEL[k]*Math.max(0,square-sum*v);
      }
      loss[cell]=lost/(c.sample_width*c.sample_height);
    }
    const quota=G<=COARSE_SHORTLIST?C:Math.floor(C*Math.min(.5,s.detail*.25)),order=Array.from({length:C},(_,i)=>i).sort((a,b)=>loss[b]-loss[a]||a-b);
    let count=0;for(let i=0;i<quota;i++){const cell=order[i];if(G>COARSE_SHORTLIST&&loss[cell]<.00001)break;full[cell]=1;count++;}
    return{values,masks:coarseMasks,mean,energy,N,full,loss,fullSearchCells:count,fullSearchQuota:quota};
  }
  function fit(source,masks,config,progress,context={}) {
    const started=now(),s=settings(config),c=config.canvas,model=MODES[s.mode],C=c.columns*c.rows,N=c.sample_width*c.sample_height,G=masks?.codes?.length,K=s.candidates,bound=estimate(config,G);
    if(bound.memoryBytes>256*1024*1024)throw new Error(`Structural synthesis needs ${Math.ceil(bound.memoryBytes/1048576)} MiB; its independent memory bound is 256 MiB. Reduce canvas, sample grid or candidate count.`);
    if(!source||source.width!==c.columns*c.sample_width||source.height!==c.rows*c.sample_height||source.pixels?.length!==source.width*source.height*4)throw new Error("Source raster does not match the configured sample grid");
    if(masks.low?.length!==G||masks.hi?.length!==G||masks.codes.some(code=>!Number.isInteger(code)||code<32||code>255)||masks.low.some(m=>m.length!==N)||masks.hi.some(m=>m.length!==c.cell_width*c.cell_height))throw new Error("Invalid raster glyph masks");
    const structure=context.structure||scope.PNG2ANSIStructure;if(!structure?.describeGlyphs||!structure?.analyseStructure)throw new Error("Structural analysis module is missing");
    const palette=paletteVectors(context.palette||scope.PNG2ANSI?.PALETTE),descriptors=structure.describeGlyphs(masks,c),analysis=structure.analyseStructure(source,config);
    progress?.(.07);
    const target=makeTarget(source,analysis,config,s),regions=regionPalettes(target.pixels,analysis,config,s,palette),features=targetFeatures(target.pixels,config),scale=multiscale(target.pixels,masks,config,s);
    // Shared presence benefits architectural outlines; fine mechanical gaps retain the existing difference-based terms.
    const outlinePairs=s.mode==="architecture",targetInk=outlinePairs?new Float32Array(C*16):null;
    if(outlinePairs)for(let i=0;i<C*16;i++)targetInk[i]=luma(features.edges[i*3],features.edges[i*3+1],features.edges[i*3+2]);
    progress?.(.15);
    const count=new Uint8Array(C),glyph=new Uint16Array(C*K),foreground=new Uint8Array(C*K),background=new Uint8Array(C*K),unary=new Float64Array(C*K),candidateEdges=new Float32Array(C*K*EDGE_VALUES),candidateMean=new Float32Array(C*K*3),candidateInk=outlinePairs?new Float32Array(C*K*16):null,candidateContrast=new Float32Array(C*K),selected=new Uint8Array(C),changes=new Uint8Array(C);
    unary.fill(Infinity);
    const lowMean=descriptors.mean||descriptors.coverage,energy=descriptors.energy||descriptors.squareSum,prior=new Float32Array(G),weights=context.referenceWeights;
    if(weights&&weights.length===G){let total=0;for(const w of weights){if(!Number.isFinite(w)||w<0)throw new Error("Reference weights must be finite non-negative counts");total+=w;}if(!Number.isFinite(total))throw new Error("Reference weight sum must be finite");if(total>0)for(let g=0;g<G;g++)prior[g]=-s.reference_bias*.0012*Math.log1p(weights[g]*G/total);}
    const hiVariance=new Float32Array(G),fineMark=new Float32Array(G),broadTone=new Uint8Array(G),distributedTone=new Uint8Array(G),toneUniformity=new Float32Array(G),physicalScale=Math.sqrt(c.cell_width*c.cell_height/128);
    for(let g=0;g<G;g++){
      if(descriptors.hiVariance)hiVariance[g]=descriptors.hiVariance[g];
      else{let square=0;for(const v of masks.hi[g])square+=v*v;hiVariance[g]=Math.max(0,square/masks.hi[g].length-descriptors.hiCoverage[g]**2);}
      const compactness=Math.min(descriptors.hiCoverage[g],1-descriptors.hiCoverage[g])/Math.max(descriptors.complexity[g],1e-9)/physicalScale;
      fineMark[g]=clamp(1-compactness/.6);
      let minX=c.cell_width,minY=c.cell_height,maxX=-1,maxY=-1;const bins=new Float64Array(8),binCounts=new Uint32Array(8);
      for(let y=0;y<c.cell_height;y++)for(let x=0;x<c.cell_width;x++){
        const v=masks.hi[g][y*c.cell_width+x],bin=Math.floor(x*2/c.cell_width)+2*Math.floor(y*4/c.cell_height);bins[bin]+=v;binCounts[bin]++;
        if(v>.3){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      }
      let coarseVariance=0;for(let bin=0;bin<8;bin++)if(binCounts[bin])coarseVariance+=binCounts[bin]*(bins[bin]/binCounts[bin]-descriptors.hiCoverage[g])**2/(c.cell_width*c.cell_height);
      toneUniformity[g]=coarseVariance/Math.max(hiVariance[g],1e-12);
      const boxWidth=maxX-minX+1,boxHeight=maxY-minY+1,fill=descriptors.hiCoverage[g]*c.cell_width*c.cell_height/Math.max(1,boxWidth*boxHeight);
      broadTone[g]=lowMean[g]>.18&&lowMean[g]<.85&&fill>.8&&(boxWidth>=c.cell_width*.85||boxHeight>=c.cell_height*.85)?1:0;
      distributedTone[g]=lowMean[g]>.12&&lowMean[g]<.88&&toneUniformity[g]<.08&&descriptors.coherence[g]<.35?1:0;
    }
    const noiseGain=8*s.abstraction*(1-s.texture)*model.noise,chromaGain=3*(s.abstraction+.35*s.coherence)*(1-s.texture)*model.region,meanHueGain=(3*s.structure+3*s.coherence)*model.region;
    let evaluatedCandidates=0,pairEvaluations=0,sampleDotProducts=0,dense=0,empty=0,horizontal=0,vertical=0;
    for(let g=1;g<G;g++){
      if(lowMean[g]>lowMean[dense]||(lowMean[g]===lowMean[dense]&&masks.codes[g]<masks.codes[dense]))dense=g;if(lowMean[g]<lowMean[empty]||(lowMean[g]===lowMean[empty]&&masks.codes[g]<masks.codes[empty]))empty=g;
      const h=descriptors.orientation[g*2]*descriptors.coherence[g],oldH=descriptors.orientation[horizontal*2]*descriptors.coherence[horizontal];if(h>oldH||(h===oldH&&masks.codes[g]<masks.codes[horizontal]))horizontal=g;
      const v=-descriptors.orientation[g*2]*descriptors.coherence[g],oldV=-descriptors.orientation[vertical*2]*descriptors.coherence[vertical];if(v>oldV||(v===oldV&&masks.codes[g]<masks.codes[vertical]))vertical=g;
    }
    // Broad filled masks and distributed halftone masks get separate coverage
    // anchors; ordinary letters must not become the tonal vocabulary by a tie.
    const toneAnchors=[...new Set([broadTone,distributedTone].flatMap(family=>[.25,.5,.75].map(coverage=>{
      let best=-1,score=Infinity;
      for(let g=0;g<G;g++)if(family[g]){const alias=family===distributedTone?.25*toneUniformity[g]:0,e=(lowMean[g]-coverage)**2+.0002*descriptors.complexity[g]+alias;if(e<score||(e===score&&(best<0||masks.codes[g]<masks.codes[best]))){score=e;best=g;}}
      return best;
    }).filter(g=>g>=0)))];
    const anchors=[...new Set([empty,dense,horizontal,vertical,...toneAnchors])],qmax=Math.min(SHORTLIST,G),dot=new Float64Array(G*3),seedFg=new Float64Array(G*3),seedBg=new Float64Array(G*3),shapePenalty=new Float64Array(G),coarseScores=new Float64Array(G),sample=new Float32Array(N*3),basePhoto=model.target==="photo"?1.3:1;
    const poolInsert=(cell,g,fi,bi,score)=>{
      const off=cell*K,used=count[cell];
      for(let i=0;i<used;i++)if(glyph[off+i]===g&&foreground[off+i]===fi&&background[off+i]===bi)return;
      let at=used;
      while(at>0){const prev=off+at-1,prevG=glyph[prev],tie=score===unary[prev]&&(masks.codes[g]<masks.codes[prevG]||(masks.codes[g]===masks.codes[prevG]&&(fi<foreground[prev]||(fi===foreground[prev]&&bi<background[prev]))));if(score<unary[prev]||tie)at--;else break;}
      if(at>=K)return;
      let same=0,last=-1;for(let i=0;i<used;i++)if(glyph[off+i]===g){same++;last=i;}
      if(same>=2){if(last<at)return;for(let i=last;i<used-1;i++){glyph[off+i]=glyph[off+i+1];foreground[off+i]=foreground[off+i+1];background[off+i]=background[off+i+1];unary[off+i]=unary[off+i+1];}count[cell]--;}
      const next=Math.min(K,count[cell]+1);for(let i=next-1;i>at;i--){glyph[off+i]=glyph[off+i-1];foreground[off+i]=foreground[off+i-1];background[off+i]=background[off+i-1];unary[off+i]=unary[off+i-1];}
      glyph[off+at]=g;foreground[off+at]=fi;background[off+at]=bi;unary[off+at]=score;count[cell]=next;
    };
    for(let cell=0;cell<C;cell++){
      const cx=cell%c.columns,cy=Math.floor(cell/c.columns),sum=[0,0,0];let sumSquare=0,sumChromaSquare=0;
      for(let y=0;y<c.sample_height;y++)for(let x=0;x<c.sample_width;x++){const at=((cy*c.sample_height+y)*source.width+cx*c.sample_width+x)*3,q=(y*c.sample_width+x)*3;for(let k=0;k<3;k++){const v=target.pixels[at+k];sample[q+k]=v;sum[k]+=v;sumSquare+=v*v*CHANNEL[k];}const lum=luma(sample[q],sample[q+1],sample[q+2]);for(let k=0;k<3;k++)sumChromaSquare+=CHANNEL[k]*(sample[q+k]-lum)**2;}
      const meanLum=luma(sum[0]/N,sum[1]/N,sum[2]/N);let meanSquare=0,meanChromaSquare=0;
      for(let k=0;k<3;k++){meanSquare+=CHANNEL[k]*(sum[k]/N)**2;meanChromaSquare+=CHANNEL[k]*(sum[k]/N-meanLum)**2;}
      const meanChroma=sum.map(v=>v/N-meanLum),chromaSupport=clamp(meanChromaSquare/.01);
      const detailAllowance=1+2*s.texture+s.detail,allowedVariance=Math.max(0,sumSquare/N-meanSquare)*detailAllowance,allowedChroma=Math.max(0,sumChromaSquare/N-meanChromaSquare)*detailAllowance;
      const shortlist=[],sal=analysis.salience[cell],sourceCoherence=analysis.coherence[cell],ox=analysis.orientation[cell*2],oy=analysis.orientation[cell*2+1],activity=clamp(analysis.texture[cell]*s.detail*3+sal*s.detail);
      const shapeCost=g=>{
        const mismatch=clamp((1-(ox*descriptors.orientation[g*2]+oy*descriptors.orientation[g*2+1]))*.5);
        return s.structure*model.shape*.016*sal*sourceCoherence*descriptors.coherence[g]*mismatch+s.structure*model.noise*.007*(1-s.texture)*(1-clamp(activity))*descriptors.complexity[g]+prior[g];
      };
      let candidates;
      if(scale.full[cell]||G<=COARSE_SHORTLIST)candidates=Array.from({length:G},(_,g)=>g);
      else{
        const ns=scale.N,cs=[0,0,0],start=cell*ns*3;let square=0;
        for(let i=0;i<ns;i++)for(let k=0;k<3;k++){const v=scale.values[start+i*3+k];cs[k]+=v;square+=CHANNEL[k]*v*v;}
        for(let g=0;g<G;g++){
          const at=g*3,mask=scale.masks[g];dot[at]=dot[at+1]=dot[at+2]=0;
          for(let i=0;i<ns;i++){const m=mask[i],q=start+i*3;dot[at]+=m*scale.values[q];dot[at+1]+=m*scale.values[q+1];dot[at+2]+=m*scale.values[q+2];}sampleDotProducts+=ns*3;
          const variance=Math.max(scale.energy[g]-scale.mean[g]**2*ns,1e-10);let residual=square;
          for(let k=0;k<3;k++){const covariance=dot[at+k]-cs[k]*scale.mean[g];residual-=CHANNEL[k]*(cs[k]**2/ns+covariance**2/variance);}
          shapePenalty[g]=shapeCost(g);coarseScores[g]=Math.max(0,residual)/ns*basePhoto+shapePenalty[g];
        }
        const limit=Math.min(G,COARSE_SHORTLIST,24+Math.round(24*clamp(sal*s.detail+analysis.corner[cell]*s.detail)));
        candidates=coarseBest(coarseScores,masks.codes,limit);
        for(const anchor of anchors)if(!candidates.includes(anchor)){let replace=candidates.length-1;while(replace>=0&&anchors.includes(candidates[replace]))replace--;if(replace>=0)candidates[replace]=anchor;}
      }
      for(const g of candidates){
        const mask=masks.low[g],at=g*3;dot[at]=dot[at+1]=dot[at+2]=0;
        for(let i=0;i<N;i++){const m=mask[i],q=i*3;dot[at]+=m*sample[q];dot[at+1]+=m*sample[q+1];dot[at+2]+=m*sample[q+2];}sampleDotProducts+=N*3;
        const mu=lowMean[g],variance=Math.max(energy[g]-mu*mu*N,1e-10);let residual=sumSquare;
        for(let k=0;k<3;k++){const covariance=dot[at+k]-sum[k]*mu,beta=covariance/variance;seedBg[at+k]=clamp(sum[k]/N-beta*mu);seedFg[at+k]=clamp(seedBg[at+k]+beta);residual-=CHANNEL[k]*(sum[k]*sum[k]/N+covariance*covariance/variance);}
        shapePenalty[g]=shapeCost(g);
        const score=Math.max(0,residual)/N*basePhoto+shapePenalty[g];let where=shortlist.length;
        while(where>0&&(score<shortlist[where-1][1]||(score===shortlist[where-1][1]&&masks.codes[g]<masks.codes[shortlist[where-1][0]])))where--;
        if(where<qmax){shortlist.splice(where,0,[g,score]);if(shortlist.length>qmax)shortlist.pop();}
      }
      for(const anchor of anchors)if(!shortlist.some(pair=>pair[0]===anchor)){let replace=shortlist.length-1;while(replace>=0&&anchors.includes(shortlist[replace][0]))replace--;if(replace>=0)shortlist[replace]=[anchor,Infinity];}
      const allowed=regions.palettes[regions.index[cell]],bgs=["ink","linework"].includes(model.target)?[0]:allowed.filter(i=>i<8);
      let toneBackground=-1,binError=Infinity;
      for(let bin=regions.index[cell]*16;bin<regions.index[cell]*16+16;bin++)if(regions.support[bin]>0){let error=0;for(let k=0;k<3;k++)error+=CHANNEL[k]*(sum[k]/N-regions.centroids[bin*3+k])**2;if(error<binError){binError=error;toneBackground=regions.toneBackgrounds[bin];}}
      for(const [g] of shortlist){
        const at=g*3,backs=nearestTwo(seedBg[at],seedBg[at+1],seedBg[at+2],bgs,palette),mu=lowMean[g];
        if(toneBackground>=0&&bgs.includes(toneBackground)&&!backs.includes(toneBackground))backs[backs.length-1]=toneBackground;
        for(const bi of backs){
          const b=palette[bi],conditional=b.map((v,k)=>clamp(v+(dot[at+k]-v*mu*N)/Math.max(energy[g],1e-12))),tone=b.map((v,k)=>clamp((sum[k]/N-(1-mu)*v)/Math.max(mu,1e-12)));
          const tones=nearestTwo(...tone,allowed,palette),fgs=toneAnchors.includes(g)?tones:nearestTwo(...conditional,allowed,palette);
          if(!fgs.includes(tones[0]))fgs[fgs.length-1]=tones[0];
          for(const fi of fgs){let error=sumSquare;const f=palette[fi];
          for(let k=0;k<3;k++){const delta=f[k]-b[k];error+=CHANNEL[k]*(N*b[k]*b[k]+2*b[k]*delta*mu*N+delta*delta*energy[g]-2*b[k]*sum[k]-2*delta*dot[at+k]);}
          const colourDistance=distance(f,b),lumDelta=luma(...f)-luma(...b);let chromaDistance=0,chromaProjection=0;
          for(let k=0;k<3;k++){const chroma=f[k]-b[k]-lumDelta;chromaDistance+=CHANNEL[k]*chroma*chroma;chromaProjection+=CHANNEL[k]*chroma*meanChroma[k];}
          // Legal colour mixtures along a real source hue remain available. Neutral
          // cells have no strong chroma axis and receive no arbitrary hue exemption.
          const offAxisChroma=Math.max(0,chromaDistance-chromaSupport*chromaProjection*chromaProjection/Math.max(meanChromaSquare,1e-12));
          // Native variance catches high-frequency texture hidden by sample-grid averaging.
          // Compactness exempts broad block shading; source variance permits genuine detail.
          const renderedMeanLum=luma(...b)+mu*lumDelta;let meanHueError=0,meanError=0;
          for(let k=0;k<3;k++){const mean=b[k]+mu*(f[k]-b[k]),chroma=mean-renderedMeanLum;meanHueError+=CHANNEL[k]*(chroma-meanChroma[k])**2;meanError+=CHANNEL[k]*(mean-sum[k]/N)**2;}
          const hueEvidence=clamp((meanChromaSquare-meanHueError)/(meanChromaSquare+.001));
          const mixtureAllowance=1-.85*hueEvidence;
          const toneAllowance=distributedTone[g]&&toneAnchors.includes(g)?clamp(hueEvidence*(.5+5*s.texture)):0;
          const nativeVariance=hiVariance[g]+(descriptors.variance[g]-hiVariance[g])*toneAllowance;
          const nativePenalty=mixtureAllowance*(noiseGain*fineMark[g]*Math.max(0,nativeVariance*colourDistance-allowedVariance)+chromaGain*Math.max(0,nativeVariance*offAxisChroma-allowedChroma));
          const toneWeight=toneAnchors.includes(g)?clamp(3*s.abstraction*hueEvidence*(1-clamp((sumSquare/N-meanSquare)/.01)),0,.8):0;
          const reconstruction=Math.max(0,error)/N*(1-toneWeight)+meanError*toneWeight;
          poolInsert(cell,g,fi,bi,reconstruction*basePhoto+shapePenalty[g]*colourDistance+nativePenalty+meanHueGain*meanHueError);evaluatedCandidates++;
          }
        }
      }
      for(let slot=0;slot<count[cell];slot++){
        const at=cell*K+slot,g=glyph[at],f=palette[foreground[at]],b=palette[background[at]];candidateContrast[at]=Math.sqrt(distance(f,b));
        for(let k=0;k<3;k++)candidateMean[at*3+k]=b[k]+lowMean[g]*(f[k]-b[k]);
        for(let e=0;e<16;e++)for(let k=0;k<3;k++)candidateEdges[at*EDGE_VALUES+e*3+k]=b[k]+descriptors.edges[g*16+e]*(f[k]-b[k]);
        if(outlinePairs)for(let e=0;e<16;e++){const offset=at*EDGE_VALUES+e*3;candidateInk[at*16+e]=luma(candidateEdges[offset],candidateEdges[offset+1],candidateEdges[offset+2]);}
      }
      if(cell%32===0)progress?.(.15+.6*cell/C);
    }
    const link=s.continuity*model.link*.085,regionWeight=s.coherence*model.region*.14,directionWeight=s.continuity*model.link*.006;
    const sharedPortGain=s.continuity*model.link*0.3;
    let endpointInitialSelections=0;
    if(outlinePairs){
      const endpointGain=0.25;
      for(let cell=0;cell<C;cell++)for(let axis=0;axis<2;axis++){
        if(axis===0?cell%c.columns+1>=c.columns:cell+c.columns>=C)continue;
        const other=cell+(axis===0?1:c.columns),leftSide=axis===0?1:3,rightSide=axis===0?0:2;
        const alignment=clamp((1+analysis.orientation[cell*2]*analysis.orientation[other*2]+analysis.orientation[cell*2+1]*analysis.orientation[other*2+1])*.5);
        const tangentX=(analysis.orientation[cell*2]+analysis.orientation[other*2])*.5,crossing=axis===0?(1+tangentX)*.5:(1-tangentX)*.5;
        const weight=sharedPortGain*endpointGain*Math.min(analysis.coherence[cell],analysis.coherence[other])*alignment*clamp((crossing-.25)/.75);
        if(!weight)continue;
        for(let endpoint=0;endpoint<2;endpoint++){
          const owner=endpoint===0?cell:other,side=endpoint===0?leftSide:rightSide;
          for(let slot=0;slot<count[owner];slot++){
            const at=owner*K+slot;let missingCost=0;
            for(let bin=0;bin<4;bin++){
              const wanted=Math.min(targetInk[cell*16+leftSide*4+bin],targetInk[other*16+rightSide*4+bin]);
              const missing=Math.max(0,wanted-candidateInk[at*16+side*4+bin]);missingCost+=missing*missing;
            }
            unary[at]+=weight*missingCost*.25;
          }
        }
      }
      // Candidate ordering was established before this additional unary term.
      // Start coordinate descent from the new unary minimum, deterministically.
      for(let cell=0;cell<C;cell++){
        let best=0;for(let slot=1;slot<count[cell];slot++)if(unary[cell*K+slot]<unary[cell*K+best]-1e-12)best=slot;
        selected[cell]=best;if(best)endpointInitialSelections++;
      }
    }
    const pair=(cell,a,other,b,axis)=>{
      pairEvaluations++;
      const at=cell*K+a,bt=other*K+b,leftSide=axis===0?1:3,rightSide=axis===0?0:2,ae=at*EDGE_VALUES+leftSide*12,be=bt*EDGE_VALUES+rightSide*12,se=cell*EDGE_VALUES+leftSide*12,te=other*EDGE_VALUES+rightSide*12;
      let seam=0;
      for(let j=0;j<12;j++){const residual=candidateEdges[ae+j]-candidateEdges[be+j]-features.edges[se+j]+features.edges[te+j];seam+=residual*residual*CHANNEL[j%3]/4;}
      let colour=0,barrier=0;
      for(let k=0;k<3;k++){const expected=features.means[cell*3+k]-features.means[other*3+k],residual=candidateMean[at*3+k]-candidateMean[bt*3+k]-expected;colour+=residual*residual*CHANNEL[k];barrier+=expected*expected*CHANNEL[k];}
      const g=glyph[at],h=glyph[bt],alignment=clamp((1+analysis.orientation[cell*2]*analysis.orientation[other*2]+analysis.orientation[cell*2+1]*analysis.orientation[other*2+1])*.5),mismatch=clamp((1-descriptors.orientation[g*2]*descriptors.orientation[h*2]-descriptors.orientation[g*2+1]*descriptors.orientation[h*2+1])*.5);
      const directional=analysis.coherence[cell]*analysis.coherence[other]*alignment*descriptors.coherence[g]*descriptors.coherence[h]*mismatch*Math.min(analysis.salience[cell],analysis.salience[other])*Math.min(candidateContrast[at],candidateContrast[bt]);
      let sharedMissing=0;
      if(outlinePairs){
        for(let bin=0;bin<4;bin++){
          const wanted=Math.min(targetInk[cell*16+leftSide*4+bin],targetInk[other*16+rightSide*4+bin]);
          const present=Math.min(candidateInk[at*16+leftSide*4+bin],candidateInk[bt*16+rightSide*4+bin]);
          const missing=Math.max(0,wanted-present);sharedMissing+=missing*missing*.25;
        }
        const tangentX=(analysis.orientation[cell*2]+analysis.orientation[other*2])*.5,crossing=axis===0?(1+tangentX)*.5:(1-tangentX)*.5;
        const sourceGate=Math.min(analysis.coherence[cell],analysis.coherence[other])*alignment*clamp((crossing-.25)/.75);
        sharedMissing*=sharedPortGain*sourceGate;
      }
      return link*seam+regionWeight*colour/(1+barrier*16)+directionWeight*directional+sharedMissing;
    };
    const totalEnergy=()=>{let e=0;for(let cell=0;cell<C;cell++){e+=unary[cell*K+selected[cell]];if(cell%c.columns+1<c.columns)e+=pair(cell,selected[cell],cell+1,selected[cell+1],0);if(cell+c.columns<C)e+=pair(cell,selected[cell],cell+c.columns,selected[cell+c.columns],1);}return e;};
    const energyTrace=[totalEnergy()],changed=[];
    for(let pass=0;pass<s.passes;pass++){
      let changeCount=0;
      for(let step=0;step<C;step++){
        const cell=pass%2?C-1-step:step,cx=cell%c.columns;
        const local=slot=>{let e=unary[cell*K+slot];if(cx>0)e+=pair(cell-1,selected[cell-1],cell,slot,0);if(cx+1<c.columns)e+=pair(cell,slot,cell+1,selected[cell+1],0);if(cell>=c.columns)e+=pair(cell-c.columns,selected[cell-c.columns],cell,slot,1);if(cell+c.columns<C)e+=pair(cell,slot,cell+c.columns,selected[cell+c.columns],1);return e;};
        let bestSlot=selected[cell],best=local(bestSlot);
        for(let slot=0;slot<count[cell];slot++){if(slot===selected[cell])continue;const e=local(slot);if(e<best-1e-12){best=e;bestSlot=slot;}}
        if(bestSlot!==selected[cell]){selected[cell]=bestSlot;changes[cell]=1;changeCount++;}
        if(step%128===0)progress?.(.75+.24*(pass+step/C)/Math.max(s.passes,1));
      }
      changed.push(changeCount);energyTrace.push(totalEnergy());if(!changeCount)break;
    }
    const chosen=new Uint16Array(C),fg=new Uint8Array(C),bg=new Uint8Array(C);let actualCandidates=0;
    for(let cell=0;cell<C;cell++){const at=cell*K+selected[cell];chosen[cell]=glyph[at];fg[cell]=foreground[at];bg[cell]=background[at];actualCandidates+=count[cell];}
    progress?.(1);
    const result={chosen,fg,bg,diagnostics:{mode:s.mode,endpointInitialSelections,toneAnchors:toneAnchors.map(g=>masks.codes[g]),energy:energyTrace,initialEnergy:energyTrace[0],finalEnergy:energyTrace.at(-1),changed,passesCompleted:changed.length,candidatesPerCell:K,storedCandidates:actualCandidates,fullSearchCells:scale.fullSearchCells,fullSearchQuota:scale.fullSearchQuota,evaluatedCandidates,pairEvaluations,sampleDotProducts,workUnits:bound.workUnits,memoryBytes:bound.memoryBytes,regionPalettes:regions.palettes,regionColumns:regions.columns,regionRows:regions.rows,silhouetteThreshold:model.target==="silhouette"?target.threshold:null,elapsedMs:now()-started}};
    if(context.inspect)result.inspection={edge:analysis.edge,salience:analysis.salience,regionIndex:regions.index,changes,sampleWidth:source.width,sampleHeight:source.height};
    return result;
  }
  scope.PNG2ANSISynthesis={MODES,DEFAULTS,SHORTLIST,COARSE_SHORTLIST,estimate,fit};
})(globalThis);
