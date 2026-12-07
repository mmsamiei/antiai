require('dotenv').config({quiet:true});
const fs = require('node:fs');
const data = require('./pairs.json');
const model = 'google/gemini-embedding-2', dimensions = 768;
const prefix = process.env.BRIDGE_EVAL_PREFIX || '';
const words = [...new Set([...data.positive.flat(), ...data.negative.flat(), ...data.paths.flat()])];
async function main() {
  const vectors = new Map();
  for (let start = 0; start < words.length; start += 16) {
    const batch = words.slice(start, start + 16);
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {method:'POST',headers:{Authorization:`Bearer ${process.env.OPENROUTER_API_KEY || process.env.JEV_API_KEY}`, 'Content-Type':'application/json'},body:JSON.stringify({model,input:batch.map(word => prefix + word),dimensions,encoding_format:'float'}),signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error(`Embedding service HTTP ${response.status}`);
    const json = await response.json();
    if (!Array.isArray(json.data) || json.data.length !== batch.length) throw Error('Invalid embedding batch');
    for (const item of json.data) {
      if (!Number.isInteger(item.index) || !Array.isArray(item.embedding) || item.embedding.length !== dimensions || !item.embedding.every(Number.isFinite)) throw Error('Invalid embedding vector');
      vectors.set(batch[item.index],item.embedding);
    }
  }
  function score(a,b) { const x=vectors.get(a),y=vectors.get(b); let dot=0,xx=0,yy=0;for(let i=0;i<dimensions;i++){dot+=x[i]*y[i];xx+=x[i]**2;yy+=y[i]**2;} return Math.round(Math.max(0,Math.min(100,100*dot/Math.sqrt(xx*yy)))*100)/100; }
  const rows = [...data.positive.map((p,i)=>({a:p[0],b:p[1],expected:true,split:i%5!==4?'train':'test'})), ...data.negative.map((p,i)=>({a:p[0],b:p[1],expected:false,split:i%5!==4?'train':'test'}))].map(x=>({...x,score:score(x.a,x.b)}));
  const train=rows.filter(r=>r.split==='train');
  const thresholds=[...new Set(train.map(r=>r.score)),100.01];
  const metrics=(list,t)=>{const pos=list.filter(r=>r.expected), neg=list.filter(r=>!r.expected);const sensitivity=pos.filter(r=>r.score>=t).length/pos.length,specificity=neg.filter(r=>r.score<t).length/neg.length;return {sensitivity,specificity,balancedAccuracy:(sensitivity+specificity)/2};};
  const ranked=thresholds.map(t=>({threshold:t,...metrics(train,t)})).sort((a,b)=>b.balancedAccuracy-a.balancedAccuracy||b.threshold-a.threshold);
  const threshold=ranked[0].threshold;
  const report={model,dimensions,prefix,createdAt:new Date().toISOString(),split:'stratified by label and list order: every fifth pair is held out (80/20)',threshold,training:metrics(train,threshold),heldOut:metrics(rows.filter(r=>r.split==='test'),threshold),errors:rows.filter(r=>(r.score>=threshold)!==r.expected),paths:data.paths.map(path=>({path,steps:path.slice(1).map((b,i)=>({a:path[i],b,score:score(path[i],b),accepted:score(path[i],b)>=threshold}))})),rows};
  fs.writeFileSync(process.env.BRIDGE_EVAL_OUTPUT || 'benchmarks/bridge/report.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({wordCount:words.length,threshold,training:report.training,heldOut:report.heldOut,errors:report.errors,paths:report.paths},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
