const traits = ['Agilidade', 'Força', 'Acuidade', 'Instinto', 'Presença', 'Conhecimento'];
const tabs = ['Resumo', 'Identidade', 'Equipamento', 'Domínios', 'Evolução', 'Anotações'];
const tabByHost = new WeakMap();
const signed = value => Number(value) >= 0 ? '+' + Number(value) : String(value);
const n = value => Number(value) || 0;
const bounded = (value, max) => Math.min(Math.max(0, value), Math.max(0, max));

export function defaultSheet(name = 'Nova personagem') {
  return {
    name, pronouns: '', ancestry: '', community: '', className: '', subclass: '', domains: '',
    level: 1, tier: '', proficiency: 1, evasion: 10,
    hp: 0, hpMax: 6, stress: 0, stressMax: 6, hope: 2, hopeMax: 6,
    traits: Object.fromEntries(traits.map(t => [t, 0])), markedTraits: {},
    armorName: '', armorEquipped: false, armorBase: 0, armorBonus: 0, armorUsed: 0,
    majorBase: 0, severeBase: 0, majorBonus: 0, severeBonus: 0, armorFeature: '',
    goldHandfuls: 0, goldBags: 0, goldChests: 0,
    hopeFeature: '', classFeature: '', heritageFeature: '', subclassFeature: '',
    experiences: [], resources: [], weapons: [], items: [], cards: [], advances: [],
    companion: '', companionExperiences: '', companionTraining: '', companionAttack: '', companionStress: 0,
    multiclass: '', multiclassDomain: '', multiclassFeature: '', scars: '',
    appearance: '', background: '', connections: '', notes: '', lore: '', sessionNotes: '', pages: []
  };
}

export function defense(sheet) {
  const level = n(sheet.level);
  return {
    major: Math.max(0, (sheet.armorEquipped ? n(sheet.majorBase) + level : level) + n(sheet.majorBonus)),
    severe: Math.max(0, (sheet.armorEquipped ? n(sheet.severeBase) + level : 2 * level) + n(sheet.severeBonus)),
    slots: Math.max(0, (sheet.armorEquipped ? n(sheet.armorBase) : 0) + n(sheet.armorBonus))
  };
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}
function button(text, action, className = '') {
  const el = element('button', className, text);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
}
function group(parent, title, description = '') {
  const section = element('section', 'dh-section');
  section.append(element('h3', '', title));
  if (description) section.append(element('p', 'dh-hint', description));
  parent.append(section);
  return section;
}
function grid(parent, className = '') {
  const div = element('div', ('dh-grid ' + className).trim());
  parent.append(div);
  return div;
}

export function renderSheet(container, stored, {save, roll, readonly = false}) {
  let data = Object.assign(defaultSheet(), structuredClone(stored || {}));
  data.traits = {...defaultSheet().traits, ...data.traits};
  let active = tabByHost.get(container) || 'Resumo';
  let serial = Promise.resolve();
  let revision = 0;
  let status;
  let body;
  function persist() {
    if (readonly) return;
    const next = structuredClone(data);
    const update = ++revision;
    status.textContent = 'Salvando…';
    serial = serial.then(async () => {
      try {
        await save(next);
        if (update === revision) status.textContent = 'Salvo';
      } catch (error) {
        status.textContent = 'Falha ao salvar: ' + (error?.message || 'tente novamente');
      }
    });
  }
  function change(fn, redraw = false) {
    if (readonly) return;
    fn();
    persist();
    if (redraw) drawBody();
  }
  function field(parent, obj, key, label, type = 'text', options = {}) {
    const wrap = element('label', 'dh-field' + (type === 'area' ? ' dh-wide' : ''));
    wrap.append(element('span', '', label));
    let ctrl;
    if (Array.isArray(type)) {
      ctrl = element('select');
      for (const choice of type) {
        const opt = element('option', '', choice);
        opt.value = choice;
        ctrl.append(opt);
      }
    } else if (type === 'area') {
      ctrl = element('textarea');
      ctrl.rows = options.rows || 3;
    } else {
      ctrl = element('input');
      ctrl.type = type;
      if (type === 'number') {
        ctrl.step = '1';
        if (options.min != null) ctrl.min = options.min;
        if (options.max != null) ctrl.max = options.max;
      }
    }
    if (type === 'checkbox') ctrl.checked = Boolean(obj[key]);
    else ctrl.value = obj[key] ?? '';
    ctrl.disabled = readonly;
    if (options.placeholder) ctrl.placeholder = options.placeholder;
    ctrl.addEventListener('change', () => {
      if (!ctrl.reportValidity()) { ctrl.value = obj[key] ?? ''; return; }
      change(() => {
        obj[key] = type === 'checkbox' ? ctrl.checked : type === 'number' ? n(ctrl.value) : ctrl.value;
        if (options.after) options.after();
      }, options.redraw);
    });
    wrap.append(ctrl);
    parent.append(wrap);
    return ctrl;
  }
  function rollButton(parent, label, payload) {
    if (readonly) return;
    parent.append(button(label, async event => {
      const btn = event.currentTarget;
      btn.disabled = true;
      try { await serial; await roll(payload()); }
      catch (error) { status.textContent = error?.message || 'Falha na rolagem'; }
      finally { btn.disabled = false; }
    }, 'dh-roll'));
  }
  function collection(parent, key, title, singular, make, draw, hint = '') {
    const section = group(parent, title, hint);
    const records = Array.isArray(data[key]) ? data[key] : (data[key] = []);
    for (const [idx, item] of records.entries()) {
      const article = element('article', 'dh-record');
      const row = grid(article);
      draw(row, item);
      if (!readonly) article.append(button('Remover ' + singular.toLowerCase(), () => {
        if (window.confirm('Remover ' + (item.name || singular.toLowerCase()) + ' da ficha?'))
          change(() => records.splice(idx, 1), true);
      }, 'dh-remove'));
      section.append(article);
    }
    if (!records.length) section.append(element('p', 'dh-empty', 'Nenhum registro.'));
    if (!readonly) section.append(button('+ ' + singular, () => change(() => records.push(make()), true)));
  }
  function meter(parent, obj, key, maxKey, title) {
    const block = element('article', 'dh-meter');
    block.append(element('strong', '', title));
    const track = element('div', 'dh-track');
    const max = Math.max(0, n(obj[maxKey]));
    const current = bounded(n(obj[key]), max);
    const count = element('output', '', current + ' / ' + max);
    track.append(count);
    const adjust = (amount, title) => {
      const btn = button(amount > 0 ? '+' : '−', () => change(() => obj[key] = bounded(current + amount, max), true));
      btn.setAttribute('aria-label', title);
      btn.disabled = readonly || (amount > 0 ? current >= max : current <= 0);
      return btn;
    };
    track.append(adjust(-1, 'Reduzir ' + title), adjust(1, 'Aumentar ' + title));
    block.append(track);
    parent.append(block);
  }
  function summary() {
    const meters = grid(group(body, 'Recursos da personagem'), 'dh-meters');
    meter(meters, data, 'hp', 'hpMax', 'PV marcados');
    meter(meters, data, 'stress', 'stressMax', 'Estresse marcado');
    meter(meters, data, 'hope', 'hopeMax', 'Esperança');
    for (const r of data.resources) meter(meters, r, 'value', 'max', r.name || 'Recurso');
    const statGrid = grid(group(body, 'Traços'), 'dh-traits');
    for (const name of traits) {
      const trait = element('article', 'dh-trait');
      trait.append(element('span', '', name), element('strong', '', signed(data.traits[name])));
      rollButton(trait, 'Testar', () => ({kind:'duality', label:name, modifier:n(data.traits[name])}));
      statGrid.append(trait);
    }
    const armor = defense(data);
    const section = group(body, 'Defesa e dano');
    const outputs = grid(section, 'dh-defense');
    for (const [title, value] of [['Evasão', data.evasion], ['Limiar maior', armor.major], ['Limiar severo', armor.severe], ['Armadura marcada', data.armorUsed + ' / ' + armor.slots]]) {
      const output = element('div');
      output.append(element('span', '', title), element('strong', '', value));
      outputs.append(output);
    }
    if (!readonly) {
      const row = element('form', 'dh-damage');
      const dmg = element('input'); dmg.type='number'; dmg.min='1'; dmg.step='1'; dmg.required=true; dmg.placeholder='0'; dmg.setAttribute('aria-label','Dano recebido');
      const lbl = element('label'); lbl.append('Dano recebido', dmg);
      const absorb = element('input'); absorb.type = 'checkbox'; absorb.disabled = data.armorUsed >= armor.slots;
      const check = element('label', 'dh-check'); check.append(absorb, ' Marcar 1 armadura');
      const apply = element('button', '', 'Aplicar dano'); apply.type = 'submit';
      row.append(lbl, check, apply);
      row.addEventListener('submit', event => {
        event.preventDefault();
        if (armor.severe < armor.major) { status.textContent = 'Ajuste os limiares em Equipamento.'; return; }
        const damage = Number(dmg.value);
        let marks = damage >= armor.severe ? 3 : damage >= armor.major ? 2 : 1;
        change(() => {
          if (absorb.checked && data.armorUsed < armor.slots) { data.armorUsed++; marks--; }
          data.hp = bounded(n(data.hp) + marks, n(data.hpMax));
        }, true);
      });
      section.append(row);
    }
    collection(body,'experiences','Experiências','Experiência',() => ({name:'', bonus:2}), (g,item) => {
      field(g,item,'name','Experiência'); field(g,item,'bonus','Bônus','number');
    }, 'Use o bônus da experiência no modificador do teste e marque o gasto de Esperança.');
    const resources = group(body, 'Ajustar recursos'); const sizes = grid(resources);
    for (const [key,label] of [['hp','PV máximos'],['stress','Estresse máximo'],['hope','Esperança máxima']])
      field(sizes,data,key+'Max',label,'number',{min:0,redraw:true,after:()=>data[key]=bounded(data[key],data[key+'Max'])});
    collection(body,'resources','Recursos personalizados','Recurso',() => ({name:'',value:0,max:3}), (g,item) => {
      field(g,item,'name','Nome','text',{redraw:true});
      field(g,item,'value','Atual','number',{min:0,max:item.max,redraw:true});
      field(g,item,'max','Máximo','number',{min:0,redraw:true,after:()=>item.value=bounded(item.value,item.max)});
    });
  }
  function identity() {
    const g = grid(group(body,'Identidade'));
    for (const [key,label] of [['name','Nome'],['pronouns','Pronomes'],['className','Classe'],['subclass','Subclasse'],['ancestry','Ancestralidade'],['community','Comunidade'],['domains','Domínios']]) field(g,data,key,label);
    field(g,data,'level','Nível','number',{min:1}); field(g,data,'evasion','Evasão','number',{min:0}); field(g,data,'proficiency','Proficiência','number',{min:1});
    const t = grid(group(body,'Valores dos traços'));
    for (const name of traits) {
      const sub = element('div'); t.append(sub);
      field(sub,data.traits,name,name,'number'); field(sub,data.markedTraits,name,'Marcado na evolução','checkbox');
    }
    const f = grid(group(body,'Características'));
    for (const [k,l] of [['hopeFeature','Habilidade de Esperança'],['classFeature','Características de classe'],['subclassFeature','Características de subclasse'],['heritageFeature','Características de herança'],['appearance','Aparência e descrição']]) field(f,data,k,l,'area');
  }
  function equipment() {
    collection(body,'weapons','Armas','Arma',() => ({name:'',slot:'Primária',trait:traits[0],range:'',die:'d8',flat:0,type:'Físico',feature:'',burden:'Uma mão'}), (g,w) => {
      field(g,w,'name','Nome'); field(g,w,'slot','Posição',['Primária','Secundária','Inventário · primária','Inventário · secundária']);
      field(g,w,'trait','Traço',traits); field(g,w,'range','Alcance'); field(g,w,'burden','Empunhadura',['Uma mão','Duas mãos']);
      field(g,w,'die','Dado de dano',['d4','d6','d8','d10','d12','d20']); field(g,w,'flat','Bônus de dano','number'); field(g,w,'type','Tipo de dano');
      field(g,w,'feature','Propriedade','area');
      rollButton(g,'Ataque',()=>({kind:'duality',label:w.name || 'Ataque',modifier:n(data.traits[w.trait])}));
      rollButton(g,'Dano',()=>({kind:'dice',label:(w.name || 'Arma')+' · dano',expression:Math.max(1,n(data.proficiency))+w.die+(n(w.flat) ? signed(w.flat) : '')}));
    });
    const armor = grid(group(body,'Armadura','Os limiares incluem o nível. Os ajustes permitem aplicar habilidades e regras da mesa.'));
    field(armor,data,'armorName','Nome'); field(armor,data,'armorEquipped','Armadura equipada','checkbox',{redraw:true,after:()=>data.armorUsed=bounded(data.armorUsed,defense(data).slots)});
    for (const [k,l,min] of [['armorBase','Pontos de armadura base',0],['armorBonus','Ajuste de armadura'],['majorBase','Limiar maior base',0],['severeBase','Limiar severo base',0],['majorBonus','Ajuste do limiar maior'],['severeBonus','Ajuste do limiar severo']]) field(armor,data,k,l,'number',{min,redraw:true,after:()=>data.armorUsed=bounded(data.armorUsed,defense(data).slots)});
    field(armor,data,'armorUsed','Armadura marcada','number',{min:0,max:defense(data).slots});
    field(armor,data,'armorFeature','Propriedade','area');
    const gold = grid(group(body,'Ouro'));
    for (const [k,l] of [['goldHandfuls','Punhados'],['goldBags','Bolsas'],['goldChests','Baús']]) field(gold,data,k,l,'number',{min:0});
    collection(body,'items','Inventário','Item',()=>({name:'',quantity:1,notes:''}),(g,i)=>{
      field(g,i,'name','Item'); field(g,i,'quantity','Quantidade','number',{min:0}); field(g,i,'notes','Descrição','area');
    });
  }
  function domains() {
    collection(body,'cards','Cartas de domínio','Carta',()=>({name:'',domain:'',level:1,type:'Habilidade',location:'Ativa',recall:0,description:''}),(g,c)=>{
      field(g,c,'name','Nome'); field(g,c,'domain','Domínio'); field(g,c,'level','Nível','number',{min:1});
      field(g,c,'type','Tipo',['Habilidade','Feitiço','Grimório','Outro']); field(g,c,'location','Local',['Ativa','Reserva']);
      field(g,c,'recall','Custo de evocação','number',{min:0}); field(g,c,'description','Efeito e observações','area');
    });
  }
  function growth() {
    const m=grid(group(body,'Evolução da personagem'));
    field(m,data,'level','Nível','number',{min:1}); field(m,data,'proficiency','Proficiência','number',{min:1});
    field(m,data,'scars','Cicatrizes','area');
    collection(body,'advances','Histórico de avanços','Avanço',()=>({level:data.level,name:'',notes:''}),(g,a)=>{
      field(g,a,'level','Nível','number',{min:1}); field(g,a,'name','Escolha'); field(g,a,'notes','Efeito','area');
    });
    const multi=grid(group(body,'Multiclasse'));
    field(multi,data,'multiclass','Classe e subclasse'); field(multi,data,'multiclassDomain','Domínio adquirido'); field(multi,data,'multiclassFeature','Características','area');
    const c=grid(group(body,'Companheiro'));
    field(c,data,'companion','Nome e descrição','area'); field(c,data,'companionExperiences','Experiências e bônus','area');
    field(c,data,'companionAttack','Ataque, alcance e dano'); field(c,data,'companionStress','Estresse marcado','number',{min:0}); field(c,data,'companionTraining','Treinos e melhorias','area');
  }
  function notes() {
    const g=grid(group(body,'Caderno da personagem'));
    for(const [k,l] of [['notes','Notas gerais'],['lore','Lore e descobertas'],['sessionNotes','Diário de sessão'],['background','História e passado'],['connections','Conexões com o grupo']]) field(g,data,k,l,'area',{rows:5});
    collection(body,'pages','Outras informações','Página',()=>({name:'',text:''}),(g,p)=>{
      field(g,p,'name','Título'); field(g,p,'text','Anotações','area',{rows:6});
    });
  }
  function drawBody() {
    body.replaceChildren();
    [summary,identity,equipment,domains,growth,notes][tabs.indexOf(active)]();
  }
  container.replaceChildren();
  const frame=element('div','dh-sheet');
  const top=element('div','dh-top');
  const nav=element('nav','dh-tabs'); nav.setAttribute('aria-label','Seções da ficha');
  status=element('small','dh-save',readonly?'Leitura':''); status.setAttribute('role','status');
  for(const title of tabs) {
    const control=button(title,()=>{
      active=title; tabByHost.set(container,title);
      for(const tab of nav.children) tab.setAttribute('aria-current',String(tab===control));
      drawBody();
    }); control.setAttribute('aria-current',String(title===active)); nav.append(control);
  }
  top.append(nav,status); body=element('div','dh-panels');
  frame.append(top,body); container.append(frame); drawBody();
}
