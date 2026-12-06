const signs = { hope: "Esperança", fear: "Medo", critical: "Sucesso crítico" };
const signed = n => n < 0 ? "− " + Math.abs(n) : "+ " + n;

function integer(value, name, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(name + " precisa ser um inteiro entre " + min + " e " + max + ".");
  return n;
}

function die(sides) {
  const bytes = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / sides) * sides;
  do { crypto.getRandomValues(bytes); } while (bytes[0] >= limit);
  return bytes[0] % sides + 1;
}

function parseExpression(expression) {
  const raw = String(expression).replace(/\s/g, "").replace(/−/g, "-").toLowerCase();
  if (raw.length > 90 || !/^[+-]?(?:\d*d\d+|\d+)(?:[+-](?:\d*d\d+|\d+))*$/.test(raw))
    throw new Error("Use uma expressão como 2d8 + 1d4 − 2.");
  const tokens = raw.match(/[+-]?(?:\d*d\d+|\d+)/g);
  let count = 0;
  const terms = tokens.map(token => {
    const sign = token.startsWith("-") ? -1 : 1;
    const value = token.replace(/^[+-]/, "");
    if (!value.includes("d")) return {sign, value: integer(value, "Bônus", 0, 9999)};
    const [amount, faces] = value.split("d");
    const n = integer(amount || 1, "Quantidade", 1, 100);
    const sides = integer(faces, "Número de faces", 2, 1000);
    count += n;
    return {sign, n, sides};
  });
  if (!count || count > 100) throw new Error("A expressão deve conter de 1 a 100 dados.");
  return terms;
}

export function resolveRoll(request, sample = die) {
  const {kind, label, modifier = 0, difficulty, reaction = false} = request;
  const mod = integer(modifier, "Modificador", -999, 999);
  const dc = difficulty == null || difficulty === "" ? null : integer(difficulty, "Dificuldade", 0, 999);
  const result = {kind, label: String(label || (kind === "duality" ? "Dualidade" : "Dados avulsos")), total: mod, outcome: null, success: null, difficulty: dc, reaction: Boolean(reaction), effects: {hope: 0, fear: 0, clearStress: 0}};
  const parts = [];
  if (kind === "duality") {
    const hope = sample(12), fear = sample(12);
    Object.assign(result, {hope, fear, outcome: hope === fear ? "critical" : hope > fear ? "hope" : "fear"});
    result.total += hope + fear;
    parts.push("Esperança " + hope, "Medo " + fear);
    const advantage = request.advantage || "normal";
    if (advantage === "advantage" || advantage === "disadvantage") {
      const bonus = sample(6) * (advantage === "advantage" ? 1 : -1);
      result.total += bonus;
      parts.push((bonus > 0 ? "Vantagem " : "Desvantagem ") + signed(bonus));
    }
    if (!reaction) {
      result.effects.hope = Number(hope >= fear);
      result.effects.fear = Number(fear > hope);
      result.effects.clearStress = Number(hope === fear);
    }
  } else if (kind === "dice") {
    for (const term of parseExpression(request.expression || "1d20")) {
      const rolls = term.n ? Array.from({length: term.n}, () => sample(term.sides)) : [];
      const value = term.sign * (rolls.length ? rolls.reduce((a,b) => a+b, 0) : term.value);
      result.total += value;
      parts.push(rolls.length ? (term.sign < 0 ? "−" : "") + term.n + "d" + term.sides + " [" + rolls.join(", ") + "]" : signed(value));
    }
  } else throw new Error("Tipo de rolagem desconhecido.");
  if (mod) parts.push("Mod. " + signed(mod));
  result.success = result.outcome === "critical" ? true : dc === null ? null : result.total >= dc;
  if (result.outcome === "critical") parts.push(signs.critical);
  else if (result.success != null) parts.push(result.success ? "Sucesso" : "Falha");
  if (result.outcome && result.outcome !== "critical") parts.push("com " + signs[result.outcome]);
  if (dc !== null) parts.push("DT " + dc);
  result.detail = parts.join(" · ");
  return result;
}

export function renderRoller(container, rollCallback) {
  container.innerHTML = `<form class="dh-roller"><h2>Rolador</h2>
    <fieldset class="roll-switch"><legend>Tipo de rolagem</legend>
    <label><input type="radio" name="kind" value="duality" checked> Dualidade</label>
    <label><input type="radio" name="kind" value="dice"> Avulsos</label></fieldset>
    <div data-dual><div class="duality-pair"><span>Esperança <b>d12</b></span><span>Medo <b>d12</b></span></div>
    <label>Teste<select name="reaction"><option value="">Ação</option><option value="reaction">Reação</option></select></label>
    <label>Condição<select name="advantage"><option value="normal">Normal</option><option value="advantage">Vantagem (+1d6)</option><option value="disadvantage">Desvantagem (−1d6)</option></select></label></div>
    <div data-dice hidden><label>Expressão<input name="expression" value="1d20" maxlength="90"></label><div class="dice-quick">` +
    [4,6,8,10,12,20,100].map(s=>`<button type="button" data-sides="${s}">d${s}</button>`).join("") + `</div></div>
    <div class="roll-grid"><label>Modificador<input type="number" name="modifier" value="0" min="-999" max="999" required></label>
    <label>Dificuldade<input type="number" name="difficulty" placeholder="Opcional" min="0" max="999"></label></div>
    <button type="submit">Rolar dualidade</button><output role="status"></output></form>`;
  const form = container.querySelector("form");
  const submit = form.querySelector('[type="submit"]');
  form.addEventListener("change", () => {
    const dual = form.elements.kind.value === "duality";
    form.querySelector("[data-dual]").hidden = !dual;
    form.querySelector("[data-dice]").hidden = dual;
    submit.textContent = dual ? "Rolar dualidade" : "Rolar dados";
  });
  form.addEventListener("click", e => {
    const sides = e.target.closest("[data-sides]")?.dataset.sides;
    if (sides) form.elements.expression.value = "1d" + sides;
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const output = form.querySelector("output");
    submit.disabled = true;
    try {
      const result = await rollCallback({...data, reaction: data.reaction === "reaction"});
      output.textContent = result?.detail ? result.total + " · " + result.detail : "Rolagem enviada.";
    } catch (err) { output.textContent = err.message; }
    finally { submit.disabled = false; }
  });
}
