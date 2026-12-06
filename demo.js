import {defaultSheet} from './sheet.js';
const key='entre-dois-dados.local.v1';
const uid='mestre-local';
const id=()=>crypto.randomUUID();
function read(){return JSON.parse(localStorage.getItem(key)||'{}');}
function mutate(change){
  const update=()=>{const rooms=read(); const result=change(rooms); localStorage.setItem(key,JSON.stringify(rooms)); return structuredClone(result);};
  return navigator.locks ? navigator.locks.request(key,update) : Promise.resolve().then(update);
}
function create(name){
  const room={id:id(),name,gm_id:uid,version:1,data:{fear:0,scene:''}};
  return {room,gm:{room_id:room.id,version:1,data:{}},sheets:[],rolls:[]};
}
const sheet=(rid,data)=>({id:id(),owner_id:uid,room_id:rid,data,version:1});
function updateRow(row,data,version){
  if(!row || row.version!==version) throw Error('Outra edição foi salva. Reabra a ficha para carregar a versão atual.');
  row.data=data;row.version++;return row;
}
export const demo={
  user:()=>({id:uid}),
  async listRooms(){return Object.values(read()).map(r=>r.room);},
  async seed(){
    return mutate(rooms=>{
      if(Object.keys(rooms).length) return Object.values(rooms)[0].room;
      const r=create('O Festim das Feras');
      r.room.data.scene='Acampamento na orla da mata';
      const hero=defaultSheet('Iara da Mata');Object.assign(hero,{className:'Patrulheira',ancestry:'Humana',community:'Da floresta',notes:'Quem deixou as pegadas do outro lado do rio?'});
      hero.traits.Agilidade=2;r.sheets.push(sheet(r.room.id,hero)); rooms[r.room.id]=r;return r.room;
    });
  },
  createRoom:name=>mutate(rooms=>{const r=create(name);rooms[r.room.id]=r;return r.room;}),
  async loadRoom(rid){const r=read()[rid];if(!r) throw Error('Mesa local indisponível.');return r;},
  createSheet:(rid,data)=>mutate(rooms=>{const s=sheet(rid,data);rooms[rid].sheets.push(s);return s;}),
  saveSheet:(sid,data,v)=>mutate(rooms=>updateRow(Object.values(rooms).flatMap(r=>r.sheets).find(s=>s.id===sid),data,v)),
  saveGM:(rid,data,v)=>mutate(rooms=>updateRow(rooms[rid].gm,data,v)),
  saveRoom:(rid,data,v)=>mutate(rooms=>updateRow(rooms[rid].room,data,v)),
  addRoll:(rid,data,sid,apply)=>mutate(rooms=>{
    const r=rooms[rid], s=r.sheets.find(s=>s.id===sid);
    if(apply && s && !data.reaction){
      if(data.effects.hope){s.data.hope=Math.min(s.data.hopeMax,s.data.hope+1);s.data.stress=Math.max(0,s.data.stress-data.effects.clearStress);s.version++;}
      if(data.effects.fear){r.room.data.fear=Math.min(r.room.data.fearMax??12,(r.room.data.fear||0)+1);r.room.version++;}
    }
    const event={id:id(),created_at:new Date().toISOString(),user_id:uid,data};r.rolls.unshift(event);r.rolls=r.rolls.slice(0,100);return event;
  })
};

