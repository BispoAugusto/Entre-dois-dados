import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoll} from './dice.js';
import {demo} from './demo.js';
import {defaultSheet,defense} from './sheet.js';

test('Ação, reação e crítico para todos os pares dos dois d12',()=>{
  for(let hope=1;hope<=12;hope++)for(let fear=1;fear<=12;fear++)for(const reaction of [false,true]){
    const faces=[hope,fear,3];const r=resolveRoll({kind:'duality',modifier:2,difficulty:99,advantage:'disadvantage',reaction},()=>faces.shift());
    assert.equal(r.total,hope+fear-1);
    assert.equal(r.outcome,hope===fear?'critical':hope>fear?'hope':'fear');
    assert.equal(r.success,hope===fear);
    assert.deepEqual(r.effects,{hope:Number(!reaction&&hope>=fear),fear:Number(!reaction&&fear>hope),clearStress:Number(!reaction&&hope===fear)});
  }
});
test('Dano composto, modificadores e expressões inválidas',()=>{
  const faces=[3,2,4];assert.equal(resolveRoll({kind:'dice',expression:'2d8 + d4 - 2'},()=>faces.shift()).total,7);
  assert.throws(()=>resolveRoll({kind:'dice',expression:'101d8'}));
});
test('Mesa local conserva fichas, rejeita versão antiga e aplica crítico',async()=>{
  Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
  const store=new Map();globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const r=await demo.createRoom('Teste'), s=await demo.createSheet(r.id,defaultSheet('Iara'));
  s.data.stress=2;await demo.saveSheet(s.id,s.data,s.version);
  await assert.rejects(demo.saveSheet(s.id,s.data,s.version));
  const critical=resolveRoll({kind:'duality'},()=>4);
  await demo.addRoll(r.id,critical,s.id,true);
  const loaded=await demo.loadRoom(r.id);
  assert.equal(loaded.sheets[0].data.hope,3);assert.equal(loaded.sheets[0].data.stress,1);assert.equal(loaded.rolls.length,1);
  assert.deepEqual(defense({...s.data,level:3,armorEquipped:true,majorBase:5,severeBase:10,armorBase:3}),{major:8,severe:13,slots:3});
});


