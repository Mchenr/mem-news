// npm run build publishes the same self-contained reader as npm run preview.
// Source: README, weekly reports, roadmap SVG, and topics/recall Markdown and SVGs.
// Projects are H2 headings and individual works H3. The roadmap labels deep-link to the H3s.
// Preview is offline except outbound links to source documents.
const {readFileSync:read,writeFileSync:write,readdirSync:ls,mkdirSync:mkdir}=require('node:fs')
const {resolve}=require('node:path')
const {marked}=require('marked')
const root=resolve(__dirname,'..')
const folder=resolve(root,'topics/recall')
const remote='https://github.com/Mchenr/mem-news/blob/main/'
const source=name=>read(resolve(folder,name),'utf8')
const body=name=>source(name).split('\n').slice(4).join('\n')
const slug=s=>s.trim().toLowerCase().replaceAll(' ','-')
function destination(url){
 const report=url.replace(remote,'').replace(/^\.\.\/\.\.\//,'').match(/^reports\/(\d{4}-\d{2}-\d{2})\.md(?:#(.+))?$/)
 if(report)return '#report-'+report[1]+(report[2]?'-'+report[2]:'')
 const [base,hash]=url.replace(remote+'topics/recall/','').split('#')
 if(base==='implementations.md')return '#'+(hash||'openviking')
 if(base==='evaluation.md')return hash?'#test-'+hash:'#test'
 if(base==='retrieval.md')return '#retrieval'+(hash?'-'+hash:'')
 if(base==='README.md')return '#'+(hash||'topic')
 if(base==='../../README.md')return '#map'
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
// Prefix every heading with its issue date so identical project names can coexist.
function article(text,prefix){
 const seen=new Set()
 return md(text).replace(/<h([23])>(.*?)<\/h\1>/g,(_,level,title)=>{
  const key=slug(title.replace(/<[^>]+>/g,'').replace(/[^\p{L}\p{N}_ -]/gu,''))
  let id=prefix+'-'+key, i=0
  while(seen.has(id))id=prefix+'-'+key+'-'+(++i)
  seen.add(id)
  return '<h'+level+' id="'+id+'">'+title+'</h'+level+'>'
 })
}
const dates=ls(resolve(root,'reports')).filter(n=>/^\d{4}-\d\d-\d\d\.md$/.test(n)).sort().reverse().map(n=>n.slice(0,10))
if(!dates.length)throw Error('No reports found')
const latest=dates[0], count=dates.length
const range=dates.at(-1)+' — '+latest
const issues=dates.map(date=>'<a href="#report-'+date+'">'+date+'</a>').join('')
const reports=dates.map(date=>{
 const key='report-'+date, file='reports/'+date+'.md'
 return '<article class="issue" id="'+key+'">'+article(read(resolve(root,file),'utf8').replace(/^# Agent Memory 周报/m,'# Agent Memory 每周资讯'),key)
  +'<p><a href="#map">返回全景图</a>　·　<a href="'+remote+file+'">GitHub 原文 ↗</a></p></article>'
}).join('')
const guideSource=read(resolve(root,'README.md'),'utf8').match(/^## 项目架构与选型$[\s\S]*?(?=^## 每周资讯更新机制$)/m)
if(!guideSource)throw Error('Missing project guide sections in README')
const guide=article(guideSource[0],'guide')
const guideNav=[...guide.matchAll(/<h2 id="([^"]+)">(.+?)<\/h2>/g)].map(([,id,label])=>'<a href="#'+id+'">'+label+'</a>').join('')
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
const [evalGuide,...studies]=body('evaluation.md').split(/^## /m)
const nav=[...evalGuide.matchAll(/^- \[(.+?)\]\(evaluation.md#(.+?)\) · (.+?)　(.+)$/gm)]
nav.unshift([null,'如何选择基准','如何选择基准','5 个 benchmark','对照范围与证据边界'])
if(nav.length!==studies.length)throw Error('Incomplete evaluation index')
const evaluation='<div class="studies"><aside aria-label="按问题切换实验">'+nav.map(([,name,id,label,question],i)=>'<a href="#test-'+id+'" title="'+question+'"><b>0'+i+'　'+name+'</b><span>'+label+'</span></a>').join('')+'</aside><div class="paper">'+studies.map((study,i)=>{
 const [id,...lines]=study.split('\n')
 if(id!==nav[i][2])throw Error(id)
 return '<article class="study" id="test-'+id+'">'+(i?'':'<h2>'+id+'</h2>')+md(lines.join('\n')).replace('<h3>','<h2>').replace('</h3>','</h2>')+'</article>'
}).join('')+'</div></div>'
// Topic families share a directory. Only the featured family's articles appear below the map.
const retrieval=article(body('retrieval.md'),'retrieval')
const families=[{
 id:'recall', name:'记忆召回',
 articles:[
  {id:'topic',name:'Agent 接入策略',question:'谁决定何时查记忆？',description:'比较固定加载、框架自动检索和模型按需检索，看看一条消息为什么会触发多次查询。',links:[['框架自动检索','自动检索的时机'],['refind-的两次检索','ReFind 补查过程']]},
  {id:'retrieval',name:'记忆检索与排序',question:'哪些记忆能进入模型的上下文？',description:'从选库、索引匹配到重排，追踪一条记忆如何入选，又可能在哪一步被过滤。',links:[['retrieval-索引与匹配','原话与事实索引'],['retrieval-返回内容与预算','返回长度与预算']]}
 ],
 references:[
  {id:'projects',name:'项目实现',question:'对照 '+projects.length+' 个项目的代码、配置和版本'},
  {id:'test',name:'社区评测',question:'查看 5 个基准上的 '+(studies.length-1)+' 组实验'}
 ]
}]
function entry(a){
 return `<a href="#${a.id}"><b>${a.name}</b><span>${a.question}</span></a>`
}
function directory(f){
 const paths=f.articles.map(a=>{
  const links=a.links.map(([id,label])=>`<a href="#${id}">${label}</a>`).join('')
  return `<div>${entry(a)}<p>${a.description}</p><div class="examples">${links}</div></div>`
 }).join('')
 const references=f.references.map(a=>`<a href="#${a.id}"><b>${a.name} →</b> ${a.question}</a>`).join('')
 return `<div class="family" id="${f.id}"><h2>${f.name}</h2><div class="paths">${paths}</div><div class="references">${references}</div></div>`
}
function topicNavigation(f){
 const links=[...f.articles,...f.references].map(a=>`<a href="#${a.id}">${a.name}</a>`).join('')
 return `<div class="topic-bar"><div class="kicker"><a href="#topics">技术专题</a>　/　${f.name}</div><div class="sections">${links}</div></div>`
}
const featured=families[0]
const feature=`<div class="row"><h2>${featured.name}</h2><a href="#topics">全部专题 →</a></div><div class="paths">${featured.articles.map(entry).join('')}</div>`
const catalog=families.map(directory).join('')
const topicBars=Object.fromEntries(families.map(f=>[f.id+'Bar',topicNavigation(f)]))
let page=read(resolve(__dirname,'recall-template.html'),'utf8')
for(const [k,v] of Object.entries({topic,retrieval,feature,catalog,...topicBars,implementations,evaluation,roadmap,issues,reports,latest,count,range,guide,guideNav,buttons:buttons.join(''),intro,chapterNav}))page=page.replaceAll('@@'+k+'@@',()=>v)
for(const id of ['topic','retrieval']){
 if(!roadmap.includes('href="#'+id+'"'))throw Error('Missing roadmap article link '+id)
}
if(/@@\w+@@/.test(page))throw Error('Unfilled slot')
for(const [,id] of page.matchAll(/href="#([^"]+)"/g)){
 if(!page.includes('id="'+decodeURIComponent(id)+'"'))throw Error('Missing destination '+id)
}
if(process.argv.includes('--pages')){
 mkdir(resolve(root,'dist'),{recursive:true})
 write(resolve(root,'dist/index.html'),page)
}else write(resolve(folder,'preview.html'),page)
console.log('Built mem-news with '+count+' reports, '+projects.length+' project guides and '+studies.length+' evaluation pages.')
