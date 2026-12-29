export function WebConfinement({seconds}:{seconds:number}){
 return <div className="web-confinement" onPointerDown={event=>event.stopPropagation()} onDragStart={event=>event.preventDefault()}>
  <div className="web-confinement-message">
   <strong role="status">蛛网束缚</strong>
   <b role="timer">{seconds}<small> 秒</small></b>
   <span>矿区已锁定 · 背包可用</span>
  </div>
 </div>;
}
