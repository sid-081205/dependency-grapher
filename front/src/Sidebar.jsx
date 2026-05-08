import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { clean, getPlatform } from './utils'

export default function Sidebar({ nodeId, allEdges, onSelect, onClose }) {
  const [view, setView] = useState('graph')
  if (!nodeId) return null
  const all = allEdges.map(e => ({ ...e, cf:clean(e.from), ct:clean(e.to) }))
  const out = all.filter(e => e.cf===nodeId)
  const inc = all.filter(e => e.ct===nodeId)
  const raw = allEdges.find(e => clean(e.from)===nodeId||clean(e.to)===nodeId)
  const plat = raw ? getPlatform(clean(raw.from)===nodeId?raw.from:raw.to) : ''

  return (
    <aside className="sidebar" key={nodeId}>
      <div className="sb-top">
        <div><span className="sb-label">node</span><h2 className="sb-title">{nodeId}</h2><span className={`sb-plat ${plat}`}>{plat}</span></div>
        <button className="sb-close" onClick={onClose}>&times;</button>
      </div>
      <div className="sb-stats">
        <div className="sb-stat in"><span className="sb-stat-n">{inc.length}</span><span className="sb-stat-l">incoming</span></div>
        <div className="sb-stat out"><span className="sb-stat-n">{out.length}</span><span className="sb-stat-l">outgoing</span></div>
      </div>
      <div className="sb-tabs">
        <button className={`sb-tab ${view==='graph'?'on':''}`} onClick={()=>setView('graph')}>graph</button>
        <button className={`sb-tab ${view==='list'?'on':''}`} onClick={()=>setView('list')}>list</button>
      </div>
      {view==='graph' ? <ForceGraph nodeId={nodeId} inc={inc} out={out} onSelect={onSelect} /> : <ListView inc={inc} out={out} onSelect={onSelect} />}
    </aside>
  )
}

function ForceGraph({ nodeId, inc, out, onSelect }) {
  const svgRef = useRef()
  const tipRef = useRef()

  useEffect(() => {
    if (!svgRef.current) return
    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    const W = svgRef.current.clientWidth||460, H = svgRef.current.clientHeight||420
    const cx = W/2, cy = H/2

    const nodes = [{ id:nodeId, type:'center' }]
    const links = []
    inc.forEach(e => { if(!nodes.find(n=>n.id===e.cf)) nodes.push({id:e.cf,type:'in'}); links.push({source:e.cf,target:nodeId,reason:e.reason,param:e.param,confidence:e.confidence}) })
    out.forEach(e => { if(!nodes.find(n=>n.id===e.ct)) nodes.push({id:e.ct,type:'out'}); links.push({source:nodeId,target:e.ct,reason:e.reason,param:e.param,confidence:e.confidence}) })

    const defs = svg.append('defs')
    defs.append('marker').attr('id','arw').attr('viewBox','0 0 10 6').attr('refX',10).attr('refY',3).attr('markerWidth',7).attr('markerHeight',5).attr('orient','auto').append('path').attr('d','M0,0.5L9,3L0,5.5').attr('fill','none').attr('stroke','#b0aaa0').attr('stroke-width',1)

    const g = svg.append('g')
    svg.call(d3.zoom().scaleExtent([.3,3]).on('zoom', e => g.attr('transform', e.transform)))

    if(inc.length) g.append('text').attr('x',W*.12).attr('y',16).text('inputs').attr('text-anchor','middle').attr('fill','#5b7a9a').style('font-size','9px').style('font-family',"'DM Mono',monospace").style('opacity',.5)
    if(out.length) g.append('text').attr('x',W*.88).attr('y',16).text('outputs').attr('text-anchor','middle').attr('fill','#b08830').style('font-size','9px').style('font-family',"'DM Mono',monospace").style('opacity',.5)

    const tip = d3.select(tipRef.current)

    const link = g.append('g').selectAll('path').data(links).join('path')
      .attr('fill','none')
      .attr('stroke', d => d.confidence==='high'?'rgba(138,154,91,0.45)':'rgba(200,195,185,0.35)')
      .attr('stroke-width', d => d.confidence==='high'?1.4:.7)
      .attr('marker-end','url(#arw)').style('cursor','pointer')
      .on('mouseenter', function(ev,d){
        d3.select(this).attr('stroke','#5a5549').attr('stroke-width',2.5)
        tip.style('opacity',1).html(`<b>${d.param}</b> <span class="conf conf-${d.confidence}">${d.confidence}</span><br/><i>${d.reason}</i>`).style('left',(ev.offsetX+14)+'px').style('top',(ev.offsetY-12)+'px')
      })
      .on('mousemove', ev => tip.style('left',(ev.offsetX+14)+'px').style('top',(ev.offsetY-12)+'px'))
      .on('mouseleave', function(_,d){
        d3.select(this).attr('stroke',d.confidence==='high'?'rgba(138,154,91,0.45)':'rgba(200,195,185,0.35)').attr('stroke-width',d.confidence==='high'?1.4:.7)
        tip.style('opacity',0)
      })

    const node = g.append('g').selectAll('g').data(nodes).join('g')
      .style('cursor', d => d.type==='center'?'default':'pointer')
      .on('click', (_,d) => { if(d.type!=='center') onSelect(d.id) })
      .call(d3.drag()
        .on('start',(e,d)=>{if(!e.active)sim.alphaTarget(.3).restart();d.fx=d.x;d.fy=d.y})
        .on('drag',(e,d)=>{d.fx=e.x;d.fy=e.y})
        .on('end',(e,d)=>{if(!e.active)sim.alphaTarget(0);d.fx=null;d.fy=null})
      )

    node.append('circle')
      .attr('r', d => d.type==='center'?18:5)
      .attr('fill', d => d.type==='center'?'#eef1e4':d.type==='in'?'#e4ecf1':'#f5ecd8')
      .attr('stroke', d => d.type==='center'?'#8a9a5b':d.type==='in'?'#5b7a9a':'#b08830')
      .attr('stroke-width', d => d.type==='center'?2:1)

    node.filter(d=>d.type!=='center').append('text')
      .text(d => d.id.length>22?d.id.slice(0,20)+'…':d.id)
      .attr('dx', d => d.type==='in'?9:-9).attr('dy','.35em')
      .attr('text-anchor', d => d.type==='in'?'start':'end')
      .attr('fill','#5a5549').style('font-size','7.5px').style('font-family',"'DM Mono',monospace").style('pointer-events','none')

    node.filter(d=>d.type==='center').append('text')
      .text(nodeId.length>18?nodeId.slice(0,16)+'…':nodeId)
      .attr('dy','.35em').attr('text-anchor','middle').attr('fill','#4a5530')
      .style('font-size','7px').style('font-family',"'DM Mono',monospace").style('font-weight','500').style('pointer-events','none')

    const sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(d=>d.id).distance(100).strength(.2))
      .force('charge', d3.forceManyBody().strength(-90))
      .force('center', d3.forceCenter(cx,cy).strength(.04))
      .force('collision', d3.forceCollide().radius(d => d.type==='center'?28:14))
      .force('x', d3.forceX(d => d.type==='in'?W*.12:d.type==='out'?W*.88:cx).strength(.25))
      .force('y', d3.forceY(cy).strength(.06))
      .alphaDecay(.04)
      .velocityDecay(.45)
      .on('tick', () => {
        link.attr('d', d => {
          const sx=d.source.x,sy=d.source.y,tx=d.target.x,ty=d.target.y,mx=(sx+tx)/2
          return `M${sx},${sy} C${mx},${sy} ${mx},${ty} ${tx},${ty}`
        })
        node.attr('transform', d => `translate(${d.x},${d.y})`)
      })
    return () => sim.stop()
  }, [nodeId, inc, out])

  return (
    <div className="sb-graph-wrap">
      <svg ref={svgRef} className="sb-graph" />
      <div ref={tipRef} className="sb-tooltip" />
    </div>
  )
}

function ListView({ inc, out, onSelect }) {
  return (
    <div className="sb-list">
      {out.length>0&&<><div className="sb-section-label">feeds into ({out.length})</div>
        {out.map((e,i)=><div key={i} className="sb-edge" onClick={()=>onSelect(e.ct)}><div className="sb-edge-top"><span className="sb-edge-name">{e.ct}</span><span className="sb-edge-param">{e.param}</span><span className={`conf conf-${e.confidence}`}>{e.confidence}</span></div><div className="sb-edge-reason">{e.reason}</div></div>)}</>}
      {inc.length>0&&<><div className="sb-section-label">receives from ({inc.length})</div>
        {inc.map((e,i)=><div key={i} className="sb-edge" onClick={()=>onSelect(e.cf)}><div className="sb-edge-top"><span className="sb-edge-name">{e.cf}</span><span className="sb-edge-param">{e.param}</span><span className={`conf conf-${e.confidence}`}>{e.confidence}</span></div><div className="sb-edge-reason">{e.reason}</div></div>)}</>}
    </div>
  )
}
