function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function number(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function field(parent, title, value, type = "text") {
  const label = element("label", title);
  const input = element(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") input.type = type;
  input.value = value ?? "";
  label.append(input);
  parent.append(label);
  return input;
}

export function renderGM(container, {gm = {}, room = {}, sheets = [], saveGM, saveRoom, roll}) {
  container.replaceChildren();
  let model = gm || {};
  let publicData = room || {};
  let saving = false;
  const styleRoot = element("section", null, "dh-gm");
  const status = element("output");
  status.setAttribute("role", "status");
  container.append(styleRoot, status);
  function button(parent, text, action, aria) {
    const btn = element("button", text);
    btn.type = "button";
    if (aria) btn.setAttribute("aria-label", aria);
    btn.onclick = async () => {
      if (saving) return;
      saving = true;
      btn.disabled = true;
      try { await action(); status.textContent = ""; }
      catch (err) { status.textContent = err.message || "Falha ao salvar."; }
      finally { saving = false; btn.disabled = false; }
    };
    parent.append(btn);
    return btn;
  }
  async function commit(key, value, shared = false) {
    if (shared) {
      const next = {...publicData, [key]: value};
      await saveRoom(next);
      publicData = next;
    } else {
      const next = {...model, [key]: value};
      await saveGM(next);
      model = next;
    }
    paint();
  }
  function panel(title, cls = "") {
    const area = element("section", null, "gm-panel " + cls);
    area.append(element("h3", title));
    styleRoot.append(area);
    return area;
  }
  function meter(parent, name, value, limit, update) {
    const line = element("div", null, "gm-meter");
    line.append(element("span", name), element("strong", value + " / " + limit));
    const dec = button(line, "−", () => update(value - 1), "Diminuir " + name);
    const inc = button(line, "+", () => update(value + 1), "Aumentar " + name);
    dec.disabled = value <= 0;
    inc.disabled = value >= limit;
    parent.append(line);
  }
  function form(parent, summary, fields, onSubmit) {
    const details = element("details");
    details.append(element("summary", summary));
    const editor = element("form", null, "gm-editor");
    details.append(editor);
    parent.append(details);
    const inputs = fields.map(entry => {
      const input = field(editor, entry.label, entry.value, entry.type);
      if (entry.required) input.required = true;
      if (entry.min != null) input.min = entry.min;
      if (entry.max != null) input.max = entry.max;
      if (entry.length != null) input.maxLength = entry.length;
      return input;
    });
    const submit = element("button", "Salvar"); submit.type = "submit";
    editor.append(submit);
    editor.onsubmit = async e => {
      e.preventDefault();
      if (saving) return;
      saving = true; submit.disabled = true;
      try {
        await onSubmit(...inputs.map(input => input.type === "number" ? Number(input.value) : input.value.trim()));
        status.textContent = "";
      } catch (err) { status.textContent = err.message || "Falha ao salvar."; }
      finally { saving = false; submit.disabled = false; }
    };
  }
  function collection(key, title, singular, make, render) {
    const area = panel(title);
    const entries = Array.isArray(model[key]) ? model[key] : [];
    const update = (id, change) => commit(key, entries.map(entry => entry.id === id ? {...entry, ...change} : entry));
    for (const entry of entries) {
      const item = element("article", null, "gm-item");
      item.append(element("h4", entry.name));
      render(item, entry, changes => update(entry.id, changes));
      const remove = element("details", null, "gm-remove");
      remove.append(element("summary", "Remover"));
      button(remove, "Confirmar remoção", () => commit(key, entries.filter(x => x.id !== entry.id)));
      item.append(remove); area.append(item);
    }
    make(area, singular, entry => commit(key, [...entries, {...entry, id: crypto.randomUUID()}]));
  }

  function paint() {
    styleRoot.replaceChildren();
    const resources = panel("Cena da mesa");
    meter(resources, "Medo", number(publicData.fear), 12, value => commit("fear", value, true));
    if (publicData.scene) resources.append(element("p", publicData.scene));
    form(resources, publicData.scene ? "Editar cena pública" : "Definir cena pública",
      [{label:"Cena visível aos jogadores", value:publicData.scene, type:"textarea", length:10000}],
      scene => commit("scene", scene, true));
    button(resources, "Rolar d20 do mestre", () => roll({kind:"dice", expression:"1d20", label:"Dado do mestre"}));

    const group = panel("Personagens na mesa");
    if (!sheets.length) group.append(element("p", "Aguardando a primeira ficha."));
    for (const {data} of sheets) {
      const line = element("div", null, "gm-party");
      line.append(element("strong", data.name || "Personagem"));
      line.append(element("span", [data.className || data.class, data.level && "Nível " + data.level].filter(Boolean).join(" · ")));
      const stats = [];
      if (data.hpMax != null) stats.push("PV marcados " + number(data.hp) + "/" + data.hpMax);
      if (data.stressMax != null) stats.push("Estresse " + number(data.stress) + "/" + data.stressMax);
      if (data.hope != null) stats.push("Esperança " + data.hope);
      if (data.evasion != null) stats.push("Evasão " + data.evasion);
      if (stats.length) line.append(element("small", stats.join(" · ")));
      group.append(line);
    }

    collection("clocks","Contagens","Criar contagem",(area, title, add) => {
      form(area,title,[{label:"Nome da contagem",required:true,length:120},{label:"Segmentos",type:"number",min:1,max:100,value:6,required:true}],
        (name,max) => add({name,max,value:0}));
    }, (item, entry, change) => {
      meter(item,"Progresso",entry.value,entry.max,value => change({value}));
      const progress = element("progress");
      progress.value = entry.value; progress.max = entry.max;
      progress.setAttribute("aria-label",entry.name); item.append(progress);
    });

    const adversaryFields = (entry = {}) => [
      {label:"Nome do adversário",value:entry.name,required:true,length:120},
      {label:"PV máximos",value:entry.maxHP ?? 5,type:"number",min:1,max:999,required:true},
      {label:"Estresse máximo",value:entry.maxStress ?? 3,type:"number",min:0,max:999,required:true},
      {label:"Dificuldade",value:entry.difficulty ?? 12,type:"number",min:0,max:999,required:true},
      {label:"Bônus de ataque",value:entry.attack ?? 0,type:"number",min:-99,max:99,required:true},
      {label:"Dados de dano",value:entry.damage ?? "1d8",required:true,length:90},
      {label:"Habilidades e limiares",value:entry.notes,type:"textarea",length:12000}
    ];
    const adversary = (name,maxHP,maxStress,difficulty,attack,damage,notes) => ({name,maxHP,maxStress,difficulty,attack,damage,notes});
    collection("adversaries","Adversários","Adicionar adversário",(area,title,add) => {
      form(area,title,adversaryFields(),(...values) => add({...adversary(...values),hp:0,stress:0}));
    }, (item, entry, change) => {
      item.append(element("p","Dificuldade " + entry.difficulty));
      meter(item,"PV marcados",entry.hp,entry.maxHP,hp => change({hp}));
      meter(item,"Estresse",entry.stress,entry.maxStress,stress => change({stress}));
      const actions = element("div",null,"gm-actions"); item.append(actions);
      button(actions,"Rolar ataque",() => roll({kind:"dice",label:entry.name + " · Ataque",expression:"1d20",modifier:entry.attack}));
      button(actions,"Rolar dano",() => roll({kind:"dice",label:entry.name + " · Dano",expression:entry.damage}));
      if (entry.notes) item.append(element("p",entry.notes));
      form(item,"Editar adversário",adversaryFields(entry),(...values) => {
        const next = adversary(...values);
        return change({...next,hp:Math.min(entry.hp,next.maxHP),stress:Math.min(entry.stress,next.maxStress)});
      });
    });

    const notes = panel("Caderno do mestre");
    if (model.notes) notes.append(element("p", model.notes));
    form(notes, model.notes ? "Editar notas privadas" : "Escrever notas privadas",
      [{label:"Preparação, segredos e lembretes",value:model.notes,type:"textarea",length:60000}],
      value => commit("notes",value));
  }
  paint();
}
