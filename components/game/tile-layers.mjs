// Both boards hide the old reward while a surface object occupies the floor.
export function tileLayers(tile,network){
 const k=tile.x+':'+tile.y,portal=tile.portal;
 const frame=portal&&(tile.x===portal.x||tile.y===portal.y||tile.x===portal.x+portal.width-1||tile.y===portal.y+portal.height-1);
 const portalBlock=frame?(portal.type==='end'?'end_portal_frame':'obsidian'):portal?.active?'portal':null;
 const block=!portal&&tile.deployment?.kind!=='rail'?tile.deployment?.kind:null;
 const obscured=!!(portalBlock||block||tile.rail||tile.cart||tile.torch||network?.rails[k]||network?.devices[k]||network?.blocks[k]||network?.burnedPoweredRails?.[k]);
 return {obscured,portalBlock,block};
}
