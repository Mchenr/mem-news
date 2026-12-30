// From the repository root, run node scripts/build-recall.cjs with marked@15.0.12 installed.
// Inputs: roadmap.svg and topics/recall/{README,implementations,evaluation}.md, plus their SVG figures.
// Projects are H2 headings and individual works H3. The roadmap labels deep-link to the H3s.
// Preview is offline except outbound links to source documents.
const {readFileSync:read,writeFileSync:write}=require('node:fs')
const {resolve}=require('node:path')
const {marked}=require('marked')
const root=resolve(__dirname,'..')
const folder=resolve(root,'topics/recall')
const remote='https://github.com/Mchenr/mem-news/blob/main/'
const source=name=>read(resolve(folder,name),'utf8')
const body=name=>source(name).split('\n').slice(4).join('\n')
const slug=s=>s.trim().toLowerCase().replaceAll(' ','-')
function destination(url){
 const [base,hash]=url.replace(remote+'topics/recall/','').split('#')
 if(base==='implementations.md')return '#'+(hash||'openviking')
 if(base==='evaluation.md')return hash?'#test-'+hash:'#test'
 if(base==='README.md')return '#'+(hash||'topic')
 if(base==='../../README.md')return '#map'
 if(base.startsWith('../../reports/'))return remote+url.slice(6)
 if(base.endsWith('.excalidraw'))return remote+'topics/recall/'+base
 return url
}
function links(html){
 return html.replace(/href="([^"]+)"( target="_blank" rel="noopener")?/g,(_,url)=>{
  const dst=destination(url)
  return 'href="'+dst+'"'+(dst.startsWith('#')?'':' target="_blank" rel="noopener"')
 })
}
const md=s=>links(marked.parse(s).replace(/<table>[\s\S]*?<\/table>/g,t=>'<div class="scroll">'+t+'</div>'))
const roadmap=links(read(resolve(root,'roadmap.svg'),'utf8')).replace(/width="\d+" height="\d+"/,'id="overview"').replace('<svg ','<svg role="group" ')
function figure(_,file,alt){
 const svg=source(file).replace(/width="\d+" height="\d+"/,'class="flow" role="img" aria-label="'+alt+'"')
 return '<div class="scroll art">'+svg+'</div>'
}
const [lead,...chapters]=body('README.md').split(/^## /m)
const intro=md(lead)
const modes=['固定加载','框架自动检索','模型按需检索']
const labels={
 '召回方案全景':'方案全景','何时需要再次检索':'何时再查','ReFind 的两次检索':'执行日志',
 '项目实现对照':'项目对照','社区工作如何演进':'技术演进','实验能回答什么':'实验结果','还有哪些问题没有答案':'开放问题'
}
const chapterNav=chapters.map((s,i)=>{
 const title=s.split('\n')[0]
 if(i<modes.length && title!==modes[i])throw Error('Unexpected mode '+title)
 const group=i===0?'记忆接入方式':title==='召回方案全景'?'方案与实例':title==='项目实现对照'?'对照与判断':''
 const caption=group?'<div class="toc-group">'+group+'</div>':''
 const number=i<3?'<span>0'+(i+1)+'</span>':''
 return caption+'<a href="#'+slug(title)+'">'+number+(labels[title]||title)+'</a>'
}).join('')
const topic=chapters.map(s=>{
 const [heading,...lines]=s.split('\n')
 const n=modes.indexOf(heading)
 if(n>=0){
  // Case headings and the closing list of implementation links should name the same projects in order.
  const cases=lines.filter(l=>l.startsWith('#### ')).map(l=>l.slice(5).split(' · ')[0])
  const footer=lines.filter(l=>l.trim()).at(-1)
  const refs=[...footer.matchAll(/\[([^\]]+)\]\(/g)].map(m=>m[1])
  if(!cases.length || refs.length!==cases.length || cases.some((name,i)=>!refs[i].startsWith(name+' ')))
   throw Error('Case headings and implementation links differ in '+heading)
 }
 const prefix=n<0?'':'<span class="index">0'+(n+1)+'</span>'
 return '<div class="chapter'+(n<0?'':' mode')+'" id="'+slug(heading)+'"><h2>'+prefix+heading+'</h2>'+md(lines.join('\n')).replace(/<p><img src="([^"]+.svg)" alt="([^"]+)"><\/p>/g,figure)+'</div>'
}).join('')
const buttons=[], projects=[]
for(const s of body('implementations.md').split(/^## /m).slice(1)){
 const [header,...works]=s.split(/^### /m)
 const name=header.trim(), id=slug(name)
 buttons.push('<a href="#'+id+'">'+name+'</a>')
 const panels=[], items=[]
 for(const work of works){
  const [heading,...lines]=work.split('\n')
  items.push('<a href="#'+heading+'">'+heading+'</a>')
  panels.push('<div class="work" id="'+heading+'"><h2>'+heading+'</h2>'+md(lines.join('\n'))+'</div>')
 }
 projects.push('<article class="project" id="'+id+'"><div class="pills worknav">'+items.join('')+'</div>'+panels.join('')+'</article>')
}
const implementations=projects.join('')
const [guide,...studies]=body('evaluation.md').split(/^## /m)
const nav=[...guide.matchAll(/^- \[(.+?)\]\(evaluation.md#(.+?)\) · (.+?)　(.+)$/gm)]
nav.unshift([null,'如何选择基准','如何选择基准','5 个 benchmark','对照范围与证据边界'])
if(nav.length!==studies.length)throw Error('Incomplete evaluation index')
const evaluation='<div class="studies"><aside aria-label="按问题切换实验">'+nav.map(([,name,id,label,question],i)=>'<a href="#test-'+id+'" title="'+question+'"><b>0'+i+'　'+name+'</b><span>'+label+'</span></a>').join('')+'</aside><div class="paper">'+studies.map((study,i)=>{
 const [id,...lines]=study.split('\n')
 if(id!==nav[i][2])throw Error(id)
 return '<article class="study" id="test-'+id+'">'+(i?'':'<h2>'+id+'</h2>')+md(lines.join('\n')).replace('<h3>','<h2>').replace('</h3>','</h2>')+'</article>'
}).join('')+'</div></div>'
let page=read(resolve(__dirname,'recall-template.html'),'utf8')
for(const [k,v] of Object.entries({topic,implementations,evaluation,roadmap,buttons:buttons.join(''),intro,chapterNav}))page=page.replace('@@'+k+'@@',()=>v)
if(/@@\w+@@/.test(page))throw Error('Unfilled slot')
for(const [,id] of page.matchAll(/href="#([^"]+)"/g)){
 if(!page.includes('id="'+decodeURIComponent(id)+'"'))throw Error('Missing destination '+id)
}
write(resolve(folder,'preview.html'),page)
