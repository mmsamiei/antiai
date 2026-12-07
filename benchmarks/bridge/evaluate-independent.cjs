require('dotenv').config({quiet:true});
const fs = require('node:fs');
const set = require('./independent.json');
const baseline = require('./report.json');
const contextual = require('./report-context.json');
const model = baseline.model, dimensions = baseline.dimensions;
const labels = [...set.positive.map(([a,b])=>({a,b,expected:true})), ...set.negative.map(([a,b])=>({a,b,expected:false}))];
const words = [...new Set(labels.flatMap(({a,b})=>[a,b]))];
async function evaluate(prefix, threshold) {
 const vectors = new Map();
 for (let offset=0;offset<words.length;offset+=16) {
  const batch=words.slice(offset,offset+16);
  const response=await fetch('https://openrouter.ai/api/v1/embeddings',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENROUTER_API_KEY || process.env.JEV_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model,dimensions,encoding_format:'float',input:batch.map(word=>prefix+word)}),signal:AbortSignal.timeout(30000)});
  if(!response.ok) throw Error(`Embedding service HTTP ${response.status}`);
  const result=await response.json(); if(!Array.isArray(result.data)||result.data.length!==batch.length) throw Error('Invalid embedding response');
  for(const item of result.data){if(!Number.isInteger(item.index)||!Array.isArray(item.embedding)||item.embedding.length!==dimensions||!item.embedding.every(Number.isFinite)) throw Error('Invalid embedding vector'); vectors.set(batch[item.index],item.embedding);}
 }
 const score=(a,b)=>{const x=vectors.get(a),y=vectors.get(b);let dot=0,xx=0,yy=0;for(let i=0;i<dimensions;i++){dot+=x[i]*y[i];xx+=x[i]**2;yy+=y[i]**2;}return Math.round(Math.max(0,Math.min(100,100*dot/Math.sqrt(xx*yy)))*100)/100;};
 const rows=labels.map(row=>({...row,score:score(row.a,row.b)}));
 const positive=rows.filter(r=>r.expected),negative=rows.filter(r=>!r.expected);
 const sensitivity=positive.filter(r=>r.score>=threshold).length/positive.length;
 const specificity=negative.filter(r=>r.score<threshold).length/negative.length;
 return {prefix,threshold,sensitivity,specificity,balancedAccuracy:(sensitivity+specificity)/2,errors:rows.filter(r=>(r.score>=threshold)!==r.expected),rows};
}
async function main(){const report={model,dimensions,createdAt:new Date().toISOString(),note:'Word-disjoint diagnostic with fixed thresholds. One ambiguous negative was replaced after the first scoring, so this is not a pristine blind evaluation.',baseline:await evaluate('',baseline.threshold),contextual:await evaluate(contextual.prefix,contextual.threshold)};fs.writeFileSync('benchmarks/bridge/independent-report.json',JSON.stringify(report,null,2)+'\n');for(const key of ['baseline','contextual']){const {threshold,sensitivity,specificity,balancedAccuracy,errors}=report[key];console.log(JSON.stringify({model:key,threshold,sensitivity,specificity,balancedAccuracy,errors},null,2));}}
main().catch(e=>{console.error(e.message);process.exitCode=1});
