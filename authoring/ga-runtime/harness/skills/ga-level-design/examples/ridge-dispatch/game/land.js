const W = 800, H = 500;

function polygon(ctx, color, points) {
  ctx.beginPath();
  points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function ellipse(ctx,x,y,rx,ry,color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,0,0,2*Math.PI);
  ctx.fill();
}

function pine(ctx,x,y,scale) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ellipse(ctx,7,1,15,5,'#31483a50');
  ctx.fillStyle = '#83654c';
  ctx.fillRect(-2,-16,4,16);
  polygon(ctx,'#3a5f4c',[[0,-43],[-12,-20],[-7,-20],[-17,-7],[17,-7],[7,-20],[12,-20]]);
  polygon(ctx,'#698365',[[0,-43],[-12,-20],[-7,-20],[-17,-7],[-3,-12]]);
  ctx.restore();
}

function station(ctx,x,y,id) {
  ctx.save();
  ctx.translate(x,y);
  if (['trailhead','lookout','fire-post','orchard'].includes(id)) {
    const roof = id === 'lookout' ? '#ad6850' : '#795a45';
    ellipse(ctx,6,-11,25,5,'#31483a52');
    ctx.fillStyle = '#ead2a1';
    ctx.fillRect(-15,-40,30,28);
    polygon(ctx,'#b19770',[[15,-40],[26,-44],[26,-16],[15,-12]]);
    polygon(ctx,roof,[[-20,-40],[0,-59],[20,-40],[30,-45],[9,-62],[0,-59]]);
    ctx.fillStyle = '#536755';
    ctx.fillRect(-4,-26,8,14);
    ctx.fillRect(-12,-33,6,6);
  } else {
    ctx.fillStyle = '#725640';
    ctx.fillRect(-2,-35,4,23);
    polygon(ctx,'#ead2a1',[[-12,-39],[8,-39],[16,-34],[8,-30],[-12,-30]]);
  }
  ctx.restore();
}

export function landscape(ctx) {
  ctx.fillStyle = '#e8c99d';
  ctx.fillRect(0,0,W,H);
  ellipse(ctx,618,103,44,44,'#fee4ac');
  for (const [color, contour] of [
    ['#a5ae8c', [[0,165],[145,84],[248,137],[341,77],[435,154],[529,121],[670,81],[800,145]]],
    ['#758d76', [[0,200],[96,160],[201,197],[332,136],[454,214],[561,148],[711,193],[800,126]]],
    ['#b4bc87', [[0,264],[144,187],[249,235],[355,200],[449,237],[574,202],[684,245],[800,218]]],
    ['#a0af7b', [[0,354],[88,293],[256,330],[388,267],[462,315],[590,254],[800,323]]],
    ['#789369', [[0,433],[116,395],[222,436],[364,405],[497,453],[647,383],[800,372]]],
  ]) polygon(ctx,color,[...contour,[W,H],[0,H]]);
  for (const [x,y,s] of [[73,300,.8],[102,290,.65],[122,311,.76],[37,404,1.48],[51,441,1.3],
    [267,408,1.08],[306,415,.8],[338,411,1.2],[560,307,.83],[578,313,1],[604,321,.69],
    [720,370,1.33],[755,384,1.1],[785,421,1.6],[495,445,1.06],[519,454,1.33]]) pine(ctx,x,y,s);
  ctx.lineCap = 'round';
  for (const [x,y] of [[24,350],[176,421],[212,429],[283,312],[318,337],[416,380],[472,334],[675,337],[691,395],[735,460]]) {
    ctx.beginPath();
    ctx.moveTo(x-7,y+2); ctx.lineTo(x,y-3); ctx.lineTo(x+9,y);
    ctx.strokeStyle = '#d5cd99'; ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function drawRoute(ctx,level,state,center,legal) {
  const byId = new Map(level.nodes.map((node) => [node.id,node]));
  for (const {from,to} of level.links) {
    const [x,y] = center(byId.get(from)), [endX,endY] = center(byId.get(to));
    const active = from === state.point && legal.includes(to);
    ctx.beginPath();
    ctx.moveTo(x,y); ctx.lineTo(endX,endY);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#53694d'; ctx.lineWidth = active ? 10 : 6; ctx.stroke();
    ctx.strokeStyle = active ? '#f9d68e' : '#d4c398'; ctx.lineWidth = active ? 6 : 3;
    if (!active) ctx.setLineDash([7,5]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const node of level.nodes) station(ctx,...center(node),node.id);
  const [x,y] = center(byId.get(state.point));
  // The hiker's feet stay on the active marker as the route changes.
  const left = x - 33;
  ellipse(ctx,left,y+5,13,5,'#31483a65');
  polygon(ctx,'#233c34',[[left-10,y-28],[left+10,y-27],[left+8,y-6],[left+10,y+3],[left+2,y+3],
    [left,y-7],[left-4,y+4],[left-11,y+4],[left-8,y-12]]);
  polygon(ctx,'#ac5944',[[left-10,y-27],[left-4,y-31],[left+9,y-28],[left+12,y-13],[left-8,y-11]]);
  ellipse(ctx,left+1,y-37,6,8,'#d9ad72');
  polygon(ctx,'#f5dd9c',[[left-10,y-39],[left-5,y-45],[left+6,y-45],[left+11,y-38],[left+1,y-37]]);
  ctx.fillStyle = '#dbac5b';
  ctx.fillRect(left-11,y-25,8,12);
}
