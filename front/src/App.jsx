import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import * as d3 from 'd3'
import googleData from './googlesuper_edges.json'
import githubData from './github_edges.json'
import { clean, buildData, getCategory } from './utils'
import Sidebar from './Sidebar'
import './styles.css'

const PLAT = {
  google: { base:'#c8cdb5', light:'#e8ebdc', ring:'#a8ae8e', text:'#515838' },
  github: { base:'#b0bcc8', light:'#dae1e8', ring:'#8a9aaa', text:'#384858' },
}

export default function App() {
  const allEdges = useMemo(() => [...googleData,...githubData],[])
  const data = useMemo(() => buildData(allEdges),[allEdges])
  const [level, setLevel] = useState('platforms')
  const [platform, setPlatform] = useState(null)
  const [category, setCategory] = useState(null)
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')
  const [conf, setConf] = useState('all')
  const [trans, setTrans] = useState(false)

  const filteredEdges = useMemo(() => {
    let e = allEdges
    if (conf !== 'all') e = e.filter(x => x.confidence === conf)
    if (search) {
      const s = search.toLowerCase()
      e = e.filter(x =>
        clean(x.from).toLowerCase().includes(s) ||
        clean(x.to).toLowerCase().includes(s) ||
        x.param.toLowerCase().includes(s) ||
        getCategory(x.from).includes(s) ||
        getCategory(x.to).includes(s)
      )
    }
    return e
  }, [allEdges, conf, search])

  const fd = useMemo(() => buildData(filteredEdges), [filteredEdges])
  const stats = useMemo(() => { const s = new Set(); filteredEdges.forEach(e => { s.add(clean(e.from)); s.add(clean(e.to)) }); return { n: s.size, e: filteredEdges.length } }, [filteredEdges])

  const drillP = useCallback(p => { setTrans(true); setTimeout(() => { setPlatform(p); setLevel('categories'); setSelected(null); setCategory(null); setTrans(false) }, 400) }, [])
  const drillC = useCallback(c => { setCategory(c); setLevel('nodes'); setSelected(null) }, [])
  const goBack = to => {
    if (to === 'platforms') { setPlatform(null); setCategory(null); setLevel('platforms'); setSelected(null) }
    else if (to === 'categories') { setCategory(null); setLevel('categories'); setSelected(null) }
  }
  const nodes = useMemo(() => (!platform || !category) ? [] : (fd.tree[platform]?.[category] || []), [fd, platform, category])

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <h1>dependencies</h1>
          <span className="meta">{stats.n} nodes · {stats.e} edges</span>
        </div>
        <div className="header-right">
          <input className="search" placeholder="search nodes, params, categories..." value={search} onChange={e => setSearch(e.target.value)} />
          {['all','high','medium','low'].map(c => (
            <button key={c} className={`pill ${conf===c?'on':''}`} onClick={() => setConf(c)}>{c}</button>
          ))}
        </div>
      </header>
      <div className="body">
        <div className="breadcrumb">
          <span className={`crumb ${level==='platforms'?'active':''}`} onClick={() => goBack('platforms')}>all</span>
          {platform && <><span className="crumb-sep">›</span><span className={`crumb ${level==='categories'?'active':''}`} onClick={() => goBack('categories')}>{platform}</span></>}
          {category && <><span className="crumb-sep">›</span><span className="crumb active">{category}</span></>}
        </div>
        <div className="canvas">
          {trans && <div className="zoom-overlay" />}
          {level === 'platforms' && !trans && <PlatformView data={fd} onDrill={drillP} />}
          {level === 'categories' && platform && <CatForceView tree={fd.tree} platform={platform} pc={PLAT[platform]||PLAT.google} edges={filteredEdges} onDrill={drillC} />}
          {level === 'nodes' && <NodeView nodes={nodes} data={fd} selected={selected} onSelect={id => setSelected(selected===id?null:id)} />}
        </div>
        {selected && <Sidebar nodeId={selected} allEdges={allEdges} onSelect={setSelected} onClose={() => setSelected(null)} />}
      </div>
    </div>
  )
}

function PlatformView({ data, onDrill }) {
  const ps = Object.entries(data.tree)
  return (
    <div className="planet-view">
      <div className="planet-connector" />
      {ps.map(([p, cats], pi) => {
        const cl = Object.entries(cats)
        const nc = cl.reduce((s,[,n]) => s+n.length, 0)
        const c = PLAT[p]||PLAT.google
        return (
          <div key={p} className="planet" style={{animationDelay:`${pi*.15}s`}} onClick={() => onDrill(p)}>
            <div className="planet-body">
              <div className="planet-glow" style={{background:c.base}} />
              <div className="planet-sphere" style={{background:`radial-gradient(circle at 30% 30%,${c.light} 0%,${c.base} 60%,${dk(c.base,20)} 100%)`}}><div className="planet-sheen" /></div>
              <div className="planet-ring" style={{borderColor:c.ring}} />
              {[...Array(12)].map((_,i) => <div key={i} className="orbit-particle" style={{'--orbit-r':`${130+(i%3)*18}px`,'--orbit-speed':`${18+i*2}s`,'--orbit-delay':`${-i*1.5}s`,'--orbit-tilt':`${55+(i%3)*8}deg`,'--dot-size':`${2+(i%3)}px`,'--dot-color':c.ring}} />)}
            </div>
            <div className="planet-info">
              <span className="planet-name" style={{color:c.text}}>{p}</span>
              <span className="planet-stat">{nc} nodes · {cl.length} categories</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function CatForceView({ tree, platform, pc, edges, onDrill }) {
  const svgRef = useRef()
  const cats = useMemo(() =>
    Object.entries(tree[platform]||{}).map(([name, nodes]) => ({
      name, nodeCount: nodes.length,
      edgeCount: edges.filter(e => nodes.some(n => n.raw===e.from||n.raw===e.to)).length,
    })).sort((a,b) => b.nodeCount-a.nodeCount)
  , [tree, platform, edges])

  useEffect(() => {
    if (!svgRef.current || !cats.length) return
    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    const W = svgRef.current.clientWidth||800, H = svgRef.current.clientHeight||600
    const cx = W/2, cy = H/2

    const nodes = [
      { id:'__c__', type:'center', r:28 },
      ...cats.map(c => ({ id:c.name, type:'moon', r: 16+Math.min(c.nodeCount*2.5, 36), nodeCount:c.nodeCount, edgeCount:c.edgeCount }))
    ]
    const links = cats.map(c => ({ source:'__c__', target:c.name }))

    const defs = svg.append('defs')
    const cg = defs.append('radialGradient').attr('id','cg'); cg.append('stop').attr('offset','0%').attr('stop-color',pc.light); cg.append('stop').attr('offset','100%').attr('stop-color',pc.base)
    const mg = defs.append('radialGradient').attr('id','mg').attr('cx','35%').attr('cy','35%'); mg.append('stop').attr('offset','0%').attr('stop-color',pc.light); mg.append('stop').attr('offset','100%').attr('stop-color',pc.base)
    const sg = defs.append('radialGradient').attr('id','sg').attr('cx','30%').attr('cy','25%'); sg.append('stop').attr('offset','0%').attr('stop-color','#fff').attr('stop-opacity',.4); sg.append('stop').attr('offset','60%').attr('stop-color','#fff').attr('stop-opacity',0)

    const g = svg.append('g')
    svg.call(d3.zoom().scaleExtent([.4,3]).on('zoom', e => g.attr('transform', e.transform)))

    const link = g.append('g').selectAll('line').data(links).join('line')
      .attr('stroke',pc.ring).attr('stroke-width',1).attr('stroke-dasharray','4,5').style('opacity',.4)

    const node = g.append('g').selectAll('g').data(nodes).join('g')
      .style('cursor', d => d.type==='center'?'default':'pointer')
      .on('click', (_,d) => { if(d.type==='moon') onDrill(d.id) })
      .call(d3.drag()
        .on('start',(e,d) => { if(!e.active) sim.alphaTarget(.15).restart(); d.fx=d.x; d.fy=d.y })
        .on('drag',(e,d) => { d.fx=e.x; d.fy=e.y })
        .on('end',(e,d) => { if(!e.active) sim.alphaTarget(0); d.fx=null; d.fy=null })
      )

    node.append('circle').attr('r', d=>d.r)
      .attr('fill', d => d.type==='center'?'url(#cg)':'url(#mg)')
      .attr('stroke', pc.ring).attr('stroke-width', d => d.type==='center'?1.5:.8)

    node.append('circle').attr('r',d=>d.r*.65)
      .attr('cx',d=>-d.r*.12).attr('cy',d=>-d.r*.12)
      .attr('fill','url(#sg)').style('pointer-events','none')

    node.filter(d=>d.type==='moon')
      .on('mouseenter',function(){d3.select(this).select('circle').transition().duration(120).attr('stroke-width',2.5)})
      .on('mouseleave',function(){d3.select(this).select('circle').transition().duration(120).attr('stroke-width',.8)})

    node.append('text').text(d => d.type==='center'?platform:d.id)
      .attr('dy', d => d.type==='center'?'0.35em':d.r+13)
      .attr('text-anchor','middle').attr('fill', d => d.type==='center'?pc.text:'#5a5549')
      .style('font-size', d => d.type==='center'?'13px':'10px')
      .style('font-family', d => d.type==='center'?"'Instrument Serif',serif":"'DM Mono',monospace")
      .style('pointer-events','none')

    node.filter(d=>d.type==='moon').append('text')
      .text(d => `${d.nodeCount}n · ${d.edgeCount}e`)
      .attr('dy',d=>d.r+23).attr('text-anchor','middle').attr('fill','#8a847a')
      .style('font-size','8px').style('font-family',"'DM Mono',monospace").style('pointer-events','none')

    const sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(d=>d.id).distance(d=>130+d.target.r).strength(.12))
      .force('charge', d3.forceManyBody().strength(d => d.type==='center'?-250:-50))
      .force('center', d3.forceCenter(cx,cy).strength(.03))
      .force('collision', d3.forceCollide().radius(d=>d.r+20).strength(.9))
      .force('radial', d3.forceRadial(d => d.type==='center'?0:200, cx, cy).strength(d => d.type==='center'?.5:.04))
      .alphaDecay(.008)
      .on('tick', () => {
        link.attr('x1',d=>d.source.x).attr('y1',d=>d.source.y).attr('x2',d=>d.target.x).attr('y2',d=>d.target.y)
        node.attr('transform', d=>`translate(${d.x},${d.y})`)
      })
    return () => sim.stop()
  }, [cats, platform, pc])

  return <svg ref={svgRef} className="cat-force-svg" />
}

function NodeView({ nodes, data, selected, onSelect }) {
  return (
    <div className="node-view">
      <div className="node-grid">
        {nodes.map((n,i) => (
          <div key={n.raw} className={`node-card ${n.platform} ${selected===n.clean?'active':''}`}
            style={{animationDelay:`${i*.015}s`}} onClick={() => onSelect(n.clean)}>
            <span className="nc-name">{n.clean}</span>
            <div className="nc-badges">
              {(data.inc[n.clean]||0)>0&&<span className="nc-badge nc-in">{data.inc[n.clean]} in</span>}
              {(data.out[n.clean]||0)>0&&<span className="nc-badge nc-out">{data.out[n.clean]} out</span>}
            </div>
          </div>
        ))}
        {nodes.length===0&&<div className="empty">no nodes match</div>}
      </div>
    </div>
  )
}

function dk(hex,a){let r=parseInt(hex.slice(1,3),16)-a,g=parseInt(hex.slice(3,5),16)-a,b=parseInt(hex.slice(5,7),16)-a;return`rgb(${Math.max(r,0)},${Math.max(g,0)},${Math.max(b,0)})`}
