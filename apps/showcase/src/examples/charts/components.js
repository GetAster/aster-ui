import { DataContext, PageScope, SharedFilters, Selection, FilterDraft } from "@getaster/data";
import { viewQuery, echartsAdapter, echartsColors, provideScope } from "@getaster/elements";
import { signal, computed, effect } from "@preact/signals-core";
import { html } from "lit-html";
import { createMockService } from "@getaster/mock";

const metadata = { $Version:"4.01", $EntityContainer:"C.Container", C:{
  Device: { $Kind:"EntityType", $Key:["id"], "@AsterData.TitleField":"name", id:{$Type:"Edm.Int32"}, name:{}, platform:{"@Validation.AllowedValues":[{Value:"Linux"},{Value:"macOS"},{Value:"Windows"}]}, online:{$Type:"Edm.Boolean"}, cost:{$Type:"Edm.Int32"} },
  DailyCost: { $Kind:"EntityType", $Key:["day"], day:{$Type:"Edm.Date"}, spend:{$Type:"Edm.Decimal",$Nullable:true,$Precision:10,$Scale:2}, budget:{$Type:"Edm.Decimal",$Precision:10,$Scale:2} },
  Container: { $Kind:"EntityContainer", Devices:{$Collection:true,$Type:"C.Device"}, DailyCosts:{$Collection:true,$Type:"C.DailyCost"} },
} };
// 28 October to 11 December, with no meter reading on 20 November.
const dailyCosts=Array.from({length:45},(_,i)=>{const day=new Date(Date.UTC(2026,9,28+i)).toISOString().slice(0,10);return {day,spend:day==="2026-11-20"?null:(5200+i*18+(i%7)*90-(i%5===0?260:0)).toFixed(2),budget:"6000.00"};});
const data = { DailyCosts:dailyCosts, Devices:Array.from({length:240},(_,i)=>({ id:i+1, name:`Device ${String(i+1).padStart(3,"0")}`, platform:i%3===0?"Linux":[1,4,7,10,16,22].includes(i%30)?"macOS":"Windows", online:i%2===0, cost:20+(i*17+i*i*3)%57 })) };
const mock = await createMockService({metadata,data,wasm:new URL("../lib/odata_mock.wasm",document.baseURI)});
const requests=[];
const ctx=await DataContext.connect(r=>{requests.push(r);return mock.transport(r);});
const scope=new PageScope(undefined,{ctx});
provideScope(document.querySelector("main"),scope);
const filters=new SharedFilters(ctx.schema);
document.querySelector("#filters").filters=filters;
const platform=signal(undefined);
const stopShare=filters.share("platform-chart",computed(()=>platform.value===undefined?undefined:{set:"Devices",kind:"value",label:`Platform is ${platform.value}`,criteria:{op:"eq",field:"platform",value:platform.value}}),()=>platform.value=undefined);
const base={set:"Devices",orderBy:[{field:"id"}]};
const collection=ctx.collection(filters.query(base),{pageSize:20,keepPages:2});
const selection=new Selection(ctx.store,collection,{multiple:true,fallback:false});
const grid=document.querySelector("#devices");
grid.ctx=ctx; grid.collection=collection; grid.selection=selection; grid.label="Devices"; grid.publish="devices"; grid.editable=true;
grid.view={columns:["name","platform","online","cost"].map(field=>({field})),sort:[{field:"id"}],filters:{},frozen:0};
const gridView=scope.value("devices.view");
const groupBase=computed(()=>{
  const view=gridView.value??grid.view;
  const valid=!view.criteria||new FilterDraft(ctx.schema,"Devices",view.criteria).result.value.valid;
  return viewQuery("Devices",valid?view:{...view,criteria:{op:"or",args:[]}});
});
const groups=ctx.groups(filters.query(groupBase,{self:"platform-chart"}),"platform");
const platforms=document.querySelector("#platforms");
const costs=document.querySelector("#costs");
let vendor,attempt=0;
const load=()=>vendor??=import(`./vendor/echarts.js${attempt?`?attempt=${attempt}`:""}`).catch(error=>{vendor=undefined;attempt++;throw error;});
const choosePlatform=value=>platform.value=platform.peek()===value?undefined:value;
const loaded=computed(()=>collection.keys.value.flatMap(key=>{
  if(key===undefined)return [];
  const entity=ctx.store.record("Devices",key).value?.entity;
  return entity?[{key,entity}]:[];
}).slice(0,20));
const chooseDevice=key=>selection.toggle(key);
const pickButton=(label,pressed,run)=>html`<aster-button class="chart-pick" .label=${label} .pressed=${pressed} @click=${run}></aster-button>`;
const retryButton=run=>html`<aster-button .label=${"Retry totals"} @click=${run}></aster-button>`;
// A device keeps its platform colour when a filter changes the order.
function platformInk(name,colors) {
  switch(name) {
    case "Linux": return "oklch(from "+colors.accent+" l 0.14 293)";
    case "macOS": return "oklch(from "+colors.accent+" l 0.13 58)";
    default: return colors.accent;
  }
}
platforms.label="Devices by platform";
// aster-allow native-table: the chart's data view is a few static rows, each with a pick button; aster-grid and aster-listbox draw a Collection of records and the library has no in-memory collection
platforms.alternative=()=>html`<table aria-busy=${groups.status.value === "loading" ? "true" : "false"}><caption>Server totals for all matching devices. Choose a platform to filter the grid.
  <aster-progress-status class="component-data-state" .busy=${groups.status.value === "loading"}
    .pendingText=${"Updating totals…"} .completeText=${"Totals updated"}
    .error=${groups.status.value === "error" ? "Unable to update totals." : undefined}></aster-progress-status>
  ${groups.status.value === "error" ? retryButton(()=>groups.refresh()) : ""}</caption><thead><tr><th scope="col">Platform</th><th scope="col">Devices</th></tr></thead><tbody>
  ${groups.rows.value!==undefined?groups.rows.value.map(row=>html`<tr><td>${pickButton(row.value??"Unspecified",platform.value===row.value,()=>choosePlatform(row.value))}</td><td>${row.count}</td></tr>`):html`<tr><td colspan="2">${groups.status.value==="error"?html`Unable to load totals. ${retryButton(()=>groups.refresh())}`:"Loading totals…"}</td></tr>`}
</tbody></table>`;
platforms.adapter=echartsAdapter({load,updateMode:"merge",option:env=>{
  const colors=echartsColors(env);
  const rows=groups.rows.value??[];
  const active=platform.value;
  return {
    animationDuration:250,animationDurationUpdate:250,animationEasing:"cubicOut",
    grid:{left:48,right:18,top:28,bottom:36},
    xAxis:{type:"category",data:rows.map(r=>r.value??"Unspecified"),axisLabel:{color:colors.text},axisTick:{show:false},axisLine:{show:false}},
    yAxis:{type:"value",minInterval:1,max:range=>Math.max(10,Math.ceil(range.max*1.1/10)*10),axisLabel:{color:colors.muted},splitLine:{lineStyle:{color:colors.rule,type:"dashed"}}},
    series:[{id:"platform-counts",type:"bar",barMaxWidth:78,
      data:rows.map(r=>({id:String(r.value),name:String(r.value),value:r.count,platform:r.value,
        itemStyle:{color:platformInk(r.value,colors),opacity:active===undefined||active===r.value?1:0.32,borderRadius:[7,7,0,0]}})),
      label:{show:true,position:"top",fontWeight:650,fontSize:15,color:colors.text}}]
  };
},click:event=>{if(event.componentType==="series"&&event.data&&"platform" in event.data)choosePlatform(event.data.platform);}});
costs.label="Loaded device costs";
// aster-allow native-table: the chart's data view is a few static rows, each with a pick button; aster-grid and aster-listbox draw a Collection of records and the library has no in-memory collection
costs.alternative=()=>html`<table><caption>First ${loaded.value.length} loaded devices of ${collection.count.value??"…"} matching. Grid scrolling loads other records. Select devices here or in the grid.</caption><thead><tr><th scope="col">Device</th><th scope="col">Cost</th></tr></thead><tbody>
  ${loaded.value.map(({key,entity})=>html`<tr><td>${pickButton(entity.name,selection.keys.value.includes(key),()=>chooseDevice(key))}</td><td>${entity.cost}</td></tr>`)}
</tbody></table>`;
costs.adapter=echartsAdapter({load,updateMode:"merge",option:env=>{
  const colors=echartsColors(env);
  const selected=selection.keys.value;
  return {
    animationDuration:250,animationDurationUpdate:250,animationEasing:"cubicOut",
    grid:{left:42,right:16,top:28,bottom:36},
    xAxis:{type:"category",data:loaded.value.map(r=>String(r.entity.id)),axisLabel:{color:colors.muted},axisTick:{show:false},axisLine:{show:false}},
    yAxis:{type:"value",axisLabel:{color:colors.muted},splitLine:{lineStyle:{color:colors.rule,type:"dashed"}}},
    series:[{id:"device-costs",type:"bar",barMaxWidth:32,
      data:loaded.value.map(({key,entity})=>({id:key,name:key,key,value:entity.cost,
        label:{show:selected.includes(key),position:"top",color:colors.text},
        itemStyle:{color:platformInk(entity.platform,colors),opacity:selected.length&&!selected.includes(key)?0.35:1,borderRadius:[4,4,0,0]}}))}]
  };
},click:event=>{if(event.componentType==="series"&&typeof event.data?.key==="string")chooseDevice(event.data.key);}});
// The line chart from the connected-charts guide's recipe: thirty days, drawn once the whole range has loaded.
const days=ctx.collection({set:"DailyCosts",filter:{op:"and",args:[{op:"ge",field:"day",value:"2026-11-06"},{op:"lt",field:"day",value:"2026-12-06"}]},orderBy:[{field:"day"}],select:["day","spend","budget"]});
days.loadAll().catch(()=>{});
const dayRows=computed(()=>days.complete.value?days.items.value:[]);
// null stays null, so ECharts leaves a gap instead of drawing a zero.
const figure=value=>value===null?null:Number(value);
const spend=document.querySelector("#daily-cost");
spend.label="Fleet running cost against budget, 6 November to 5 December";
// aster-allow native-table: the chart's data view is thirty static rows; aster-grid draws a Collection of records and this table follows the chart's loaded range
spend.alternative=()=>html`<table><caption>Daily running cost and budget</caption><thead><tr><th scope="col">Day</th><th scope="col">Cost</th><th scope="col">Budget</th></tr></thead><tbody>${days.complete.value
  ?dayRows.value.map(row=>html`<tr><td>${row.day}</td><td>${row.spend??"No reading"}</td><td>${row.budget}</td></tr>`)
  :html`<tr><td colspan="3">${days.status.value==="error"?"Unable to load the daily costs.":"Loading the daily costs…"}</td></tr>`}</tbody></table>`;
spend.adapter=echartsAdapter({load,updateMode:"merge",option:env=>{
  const colors=echartsColors(env);
  const axis={axisLabel:{color:colors.muted},axisLine:{lineStyle:{color:colors.rule}}};
  const line=(id,name,field,color,type)=>({id,name,type:"line",showSymbol:false,data:dayRows.value.map(row=>[row.day,figure(row[field])]),smooth:0.18,lineStyle:{color,type,width:id==="spend"?3:2},itemStyle:{color},areaStyle:id==="spend"?{color:{type:"linear",x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color},{offset:1,color:colors.surface}]},opacity:0.32}:undefined});
  return {grid:{left:56,right:16,top:36,bottom:32},legend:{top:0,textStyle:{color:colors.text}},xAxis:{type:"time",...axis},yAxis:{type:"value",scale:true,...axis,splitLine:{lineStyle:{color:colors.rule}}},
    series:[line("spend","Cost","spend",colors.accent,"solid"),line("budget","Budget","budget",colors.muted,"dashed")]};
}});
const availability=document.querySelector("#online");
Object.assign(availability,{label:"Online only",labelled:true,labelPosition:"end"});
availability.addEventListener("change",event=>event.currentTarget.checked?filters.set({by:"online",label:"Online only",set:"Devices",criteria:{op:"eq",field:"online",value:true}}):filters.remove("online"));
const hide=document.querySelector("#hide");
hide.label="Hide charts";
hide.pressed=false;
hide.addEventListener("click",()=>{const charts=document.querySelector("#charts");charts.hidden=!charts.hidden;hide.pressed=charts.hidden;});
document.querySelector("#reload").label="Remount charts";
for(const [id,label] of [["add-linux","Add Linux device"],["add-windows","Add Windows device"]])document.querySelector(`#${id}`).label=label;
document.querySelector("#reload").addEventListener("click",()=>{platforms.remove();costs.remove();document.querySelector("#charts").append(platforms,costs);});
const changing=signal(false);
const targets=()=>selection.records.peek().length?selection.records.peek():loaded.peek().map(row=>row.entity);
effect(()=>{
  const busy=changing.value;
  const selected=selection.count.value;
  const count=selected||loaded.value.length;
  document.querySelector("#raise-costs").label=selected?"Raise selected costs":"Raise displayed costs";
  document.querySelector("#toggle-status").label=selected?"Toggle selected status":"Toggle displayed status";
  for(const id of ["raise-costs","toggle-status"])document.querySelector(`#${id}`).disabled=busy||count===0;
  for(const id of ["add-linux","add-windows"])document.querySelector(`#${id}`).disabled=busy;
});
async function changeData(action) {
  if(changing.peek())return;
  changing.value=true;
  try {
    if(!(await grid.finishEditing())){document.querySelector("#data-status").textContent="Finish the current edit before changing the fleet.";return;}
    document.querySelector("#data-status").textContent=await action();
  }
  catch(error){document.querySelector("#data-status").textContent=`Couldn’t change the fleet: ${error.message}`;}
  finally{changing.value=false;}
}
document.querySelector("#raise-costs").addEventListener("click",()=>changeData(async()=>{
  const records=[...targets()];
  await Promise.all(records.map(record=>ctx.update("Devices",JSON.stringify([record.id]),{cost:Number(record.cost)+10})));
  return `Raised costs by 10 for ${records.length} ${records.length===1?"device":"devices"}.`;
}));
document.querySelector("#toggle-status").addEventListener("click",()=>changeData(async()=>{
  const records=[...targets()];
  await Promise.all(records.map(record=>ctx.update("Devices",JSON.stringify([record.id]),{online:!record.online})));
  return `Updated online status for ${records.length} ${records.length===1?"device":"devices"}.`;
}));
let nextId=241;
for(const [id,platform] of [["add-linux","Linux"],["add-windows","Windows"]])document.querySelector(`#${id}`).addEventListener("click",()=>changeData(async()=>{
  const number=nextId++;
  await ctx.create("Devices",{id:number,name:`Device ${String(number).padStart(3,"0")}`,platform,online:true,cost:35});
  return `Added ${platform} device ${number}. Only devices matching the current filters appear in the grid.`;
}));
// The page owns borrowed data models; individual hosts dispose only their sessions.
window.addEventListener("pagehide",()=>{stopShare();groups.dispose();ctx.release(collection);ctx.release(days);},{once:true});
if(new URLSearchParams(location.search).has("debug"))globalThis.componentDemo={ctx,mock,requests,collection,selection,filters,groups,platforms,costs,loaded,platform};
