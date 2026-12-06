import config from './config.js';
import {initCloud} from './cloud.js';
import {demo} from './demo.js';
import {renderSheet,defaultSheet} from './sheet.js';
import {resolveRoll,renderRoller} from './dice.js';
import {renderGM} from './console.js';

const $=id=>document.getElementById(id);
const main=$('main'), modal=$('modal');
const cloud=config.url ? initCloud(config.url,config.key) : null;
let api=cloud||demo, state=null, selected=null, view='sheet', generation=0, busy=0, timer;
const invitation=new URLSearchParams(location.search).get('convite')||'';
function node(tag,text,cls){const el=document.createElement(tag);if(text!=null) el.textContent=text;if(cls) el.className=cls;return el;}
function toast(message){$('toast').textContent=message;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',6500);}
function action(text,fn,cls){
  const el=node('button',text,cls);
  el.type='button';el.onclick=async()=>{el.disabled=true;try{await fn();}catch(e){toast(e.message);}finally{el.disabled=false;}};
  return el;
}
function dialog(title,fields,confirm,callback,info=''){
  $('dialog-title').textContent=title;$('fields').replaceChildren();$('form-error').textContent='';
  if(info) $('fields').append(node('p',info));
  fields.forEach(([name,label,type='text',value=''])=>{
    const wrap=node('label',label,'field'), input=node('input');input.type=type;input.name=name;input.value=value;input.required=true;
    if(type==='password') input.autocomplete=confirm==='Criar conta'?'new-password':'current-password';
    if(type==='email') input.autocomplete='email';
    wrap.append(input);$('fields').append(wrap);
  });
  $('submit').textContent=confirm;$('submit').disabled=false;modal.showModal();
  $('form').onsubmit=async e=>{e.preventDefault();$('submit').disabled=true;$('cancel').disabled=true;
    try{await callback(Object.fromEntries(new FormData(e.target)));modal.close();}
    catch(err){$('form-error').textContent=err.message;}finally{$('submit').disabled=false;$('cancel').disabled=false;}
  };
}
$('cancel').onclick=()=>modal.close();
function gm(){return state?.room.gm_id===api.user()?.id;}
function mySheet(s){return s && (gm()||s.owner_id===api.user()?.id);}
function auth(signup=false){
  dialog(signup?'Criar conta':'Entrar na mesa',[['email','E-mail','email'],['password','Senha','password']],signup?'Criar conta':'Entrar',async d=>{
    if(signup) await cloud.signUp(d.email,d.password);else await cloud.signIn(d.email,d.password);
    if(!cloud.user()){toast('Confira seu e-mail para confirmar o cadastro e entre com sua senha.');return;}
    api=cloud;await home();
  });
}
async function home(){
  const seq=++generation;state=null;selected=null;
  const online=api===cloud && !!cloud;
  const signed=online && !!api.user();
  const rows=online && !signed ? [] : await api.listRooms();
  if(seq!==generation)return;
  main.replaceChildren();
  const account=$('account');account.hidden=!cloud;
  account.textContent=online && signed?'Sair':online?'Entrar':'Mesa online';
  account.onclick=async()=>{try{if(signed) await cloud.signOut();api=cloud;await home();if(online&&!signed)auth();}catch(e){toast(e.message);}};
  const hero=node('section',null,'hero');hero.append(node('h1','Suas mesas'),node('p',online?'Fichas, dados e anotações para as suas sessões de Daggerheart.':'Crie fichas e experimente a sessão do mestre. Neste modo, as mesas ficam salvas neste navegador.'));
  const bar=node('div',null,'actions');hero.append(bar);main.append(hero);
  if(online && !signed){
    bar.append(action('Entrar',()=>auth(),'primary'),action('Criar conta',()=>auth(true)),action('Experimentar mesa local',async()=>{api=demo;const r=await demo.seed();await open(r.id);}));
    if(invitation)main.append(node('p','Você recebeu um convite. Entre com sua conta para participar.','notice'));return;
  }
  bar.append(action('Criar mesa',()=>dialog('Nova mesa',[['name','Nome da campanha']],'Criar mesa',async d=>{const name=d.name.trim();if(!name)throw Error('Informe um nome.');await open((await api.createRoom(name)).id);}), 'primary'));
  if(online)bar.append(action('Entrar por convite',()=>join()));
  else if(!rows.length)bar.append(action('Explorar O Festim das Feras',async()=>open((await demo.seed()).id)));
  const heading=node('h2',online?'Campanhas':'Campanhas neste navegador');main.append(heading);
  if(!rows.length)main.append(node('p','Sua primeira mesa aparecerá aqui.','empty'));
  const cards=node('div',null,'room-grid');
  rows.forEach(r=>{const card=action('',()=>open(r.id),'room-card');card.append(node('span',r.gm_id===api.user().id?'Mestre':'Jogador','meta'),node('strong',r.name),node('span',r.data?.scene||'Abrir mesa','meta'));cards.append(card);});main.append(cards);
  if(online && invitation && !sessionStorage.getItem('handled:'+invitation)){ if(modal.open)modal.addEventListener('close',join,{once:true});else join(); }
}
function join(){
  dialog('Entrar por convite',[['code','Código da mesa','text',invitation]],'Participar',async d=>{
    const r=await cloud.joinRoom(d.code.trim());await open(r.id);sessionStorage.setItem('handled:'+invitation,'1');
  });
}
async function open(id){
  const seq=++generation, next=await api.loadRoom(id);if(seq!==generation)return;
  state=next;selected=state.sheets.find(s=>s.owner_id===api.user().id)?.id||state.sheets[0]?.id||null;
  view=gm()&&!selected?'gm':'sheet';
  main.innerHTML='<div class="toolbar"><div id="back"></div><span id="mode" class="sync"></span></div><div class="room-head"><h1 id="room-title"></h1><p id="scene"></p></div><div class="toolbar"><nav class="tabs" id="views" aria-label="Visão da mesa"></nav><div id="invite"></div></div><div class="layout"><section><div id="picker"></div><div id="content"></div></section><aside class="rail"><section class="panel"><div id="roller"></div><label><input type="checkbox" id="auto" checked> Aplicar recursos à ficha selecionada</label></section><section class="panel"><h2>Histórico da mesa</h2><ol class="log" id="log"></ol></section></aside></div>';
  $('back').append(action('Minhas mesas',home,'crumb'));$('room-title').textContent=next.room.name;
  $('mode').textContent=api===demo?'Mesa local · neste navegador':'Mesa online · atualiza a cada 5 s';
  $('account').hidden=true;
  if(gm()&&api!==demo)$('invite').append(action('Convidar jogadores',async()=>{
    const code=await api.invite(id);
    const link=new URL(location.pathname,location.origin);link.searchParams.set('convite',code);
    dialog('Convite da mesa',[],'Copiar link',async()=>{await navigator.clipboard.writeText(link.href);toast('Link copiado.');},'Código para os jogadores: '+code);
  }));
  renderRoller($('roller'),roll);paint();
}
function paint(){
  if(!state)return;
  $('views').replaceChildren();
  for(const [id,label] of [['sheet','Fichas'],...(gm()?[['gm','Painel do mestre']]:[])]){
    const tab=action(label,()=>{view=id;paint();},view===id?'active':'');tab.setAttribute('aria-current',view===id?'page':'false');$('views').append(tab);
  }
  paintMeta();const picker=$('picker');picker.replaceChildren();
  const rid=state.room.id,service=api,content=$('content');
  if(view==='gm'){
    const roomVersion={value:state.room.version},gmVersion={value:state.gm.version};
    const save=async(kind,data,ref)=>{
      busy++;try{const updated=await service[kind==='room'?'saveRoom':'saveGM'](rid,data,ref.value);ref.value=updated.version;
        if(state?.room.id===rid){state[kind]=updated;paintMeta();}
      }finally{busy--;}
    };
    renderGM(content,{room:state.room.data,gm:state.gm.data,sheets:state.sheets,roll,saveRoom:d=>save('room',d,roomVersion),saveGM:d=>save('gm',d,gmVersion)});return;
  }
  const line=node('div',null,'character-bar');picker.append(line);
  const select=node('select');select.setAttribute('aria-label','Personagem');
  for(const s of state.sheets){const op=node('option',s.data.name);op.value=s.id;select.append(op);}
  if(state.sheets.length){select.value=selected;select.onchange=()=>{selected=select.value;paint();};line.append(select);}
  line.append(action('Nova ficha',()=>dialog('Criar personagem',[['name','Nome da personagem']],'Criar ficha',async d=>{
    if(!d.name.trim())throw Error('Informe o nome.');const s=await service.createSheet(rid,defaultSheet(d.name.trim()));
    state=await service.loadRoom(rid);selected=s.id;paint();
  })));
  const s=state.sheets.find(x=>x.id===selected);
  if(!s){content.replaceChildren(node('p','Crie uma ficha para começar.','notice'));return;}
  let version=s.version;
  renderSheet(content,s.data,{readonly:!mySheet(s),roll,save:async d=>{
    busy++;try{const updated=await service.saveSheet(s.id,d,version);version=updated.version;
      if(state?.room.id===rid){const i=state.sheets.findIndex(x=>x.id===s.id);if(i>=0)state.sheets[i]=updated;
      if(select.value===s.id)select.selectedOptions[0].textContent=d.name;}
    }finally{busy--;}
  }});
}
function paintMeta(){
  $('scene').textContent=[state.room.data.scene,'Medo '+(state.room.data.fear||0)].filter(Boolean).join(' · ');
  const log=$('log');log.replaceChildren();
  if(!state.rolls.length)log.append(node('li','Aguardando a primeira rolagem.','empty'));
  for(const r of state.rolls){
    const li=node('li');li.append(node('b',r.data.total),node('strong',r.data.label),node('small',r.data.detail),node('small',[r.data.actor,new Date(r.created_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · ')));log.append(li);
  }
  const s=state.sheets.find(x=>x.id===selected);$('auto').disabled=view!=='sheet'||!mySheet(s);
}
async function roll(request){
  const result=resolveRoll(request),s=state.sheets.find(x=>x.id===selected), rid=state.room.id, service=api;
  const apply=result.kind==='duality'&&!result.reaction&&view==='sheet'&&mySheet(s)&&$('auto').checked;
  result.actor=view==='gm'?'Mestre':mySheet(s)?s.data.name:'Mesa';
  busy++;try{
    await service.addRoll(rid,result,apply?s.id:null,Boolean(apply));
    const next=await service.loadRoom(rid);
    if(state?.room.id===rid){state=next;if(apply)paint();else paintMeta();}
    return result;
  }finally{busy--;}
}
let polling=false;
setInterval(async()=>{
  if(!state||busy||polling||modal.open||document.hidden)return;
  const old=state,rid=old.room.id,seq=generation;
  polling=true;
  try{
    const next=await api.loadRoom(rid);if(old!==state||seq!==generation||busy||modal.open)return;
    const changed=JSON.stringify([old.sheets,old.gm,old.room])!==JSON.stringify([next.sheets,next.gm,next.room]);
    if(changed && document.activeElement?.matches('input,textarea,select')){ $('mode').textContent='Atualização disponível · termine sua edição';return;}
    state=next;if(!selected&&next.sheets.length)selected=next.sheets[0].id;
    if(changed)paint();else if(old.rolls[0]?.id!==next.rolls[0]?.id)paintMeta();
    $('mode').textContent=api===demo?'Mesa local · neste navegador':'Mesa online · sincronizada';
  }catch(e){if(state?.room.id===rid)$('mode').textContent='Falha ao sincronizar · '+e.message;}finally{polling=false;}
},5000);
home().catch(e=>{main.replaceChildren(node('p',e.message,'notice'),action('Tentar novamente',home));});

