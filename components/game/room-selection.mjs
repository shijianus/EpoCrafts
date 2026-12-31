export const DEFAULT_PUBLIC_ROOM='v301-public';
export const ROOM_CODE_PATTERN=String.raw`[a-z0-9][a-z0-9\-]{2,23}`;
const roomCodeRegex=new RegExp(`^(?:${ROOM_CODE_PATTERN})$`);

/** @param {unknown} value */
export function safeRoom(value){
 return typeof value==='string'?value.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,24):'';
}
/** @param {string} room */
export const validRoom=room=>roomCodeRegex.test(room);

/** Upgrade only the implicit old public-room preference. Explicit links and
 * custom saved rooms keep their original progress and historical rules.
 * @param {{urlRoom?:string|null,savedRoom?:string|null}} [options]
 */
export function selectInitialRoom({urlRoom=null,savedRoom=null}={}){
 const requested=safeRoom(urlRoom);
 if(validRoom(requested))return requested;
 const saved=safeRoom(savedRoom);
 return validRoom(saved)&&!['world','v271-public'].includes(saved)?saved:DEFAULT_PUBLIC_ROOM;
}
