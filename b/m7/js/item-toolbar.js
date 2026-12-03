// Coordinates are relative to the 3D view, before its offset in the preview panel.
export function toolbarPosition(points, view, bar) {
  const margin=8,gap=20;
  const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
  const midX=points.reduce((n,p)=>n+p.x,0)/points.length;
  const above=minY-bar.height-gap,below=maxY+gap;
  const top=above>=margin?above:below+bar.height<=view.height-margin?below:
    (minY>view.height-maxY?margin:view.height-bar.height-margin);
  return {left:Math.max(margin,Math.min(view.width-bar.width-margin,midX-bar.width/2)),
    top:Math.max(margin,Math.min(view.height-bar.height-margin,top))};
}
