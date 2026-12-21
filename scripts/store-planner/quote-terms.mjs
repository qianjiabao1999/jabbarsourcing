// 询价页只需要这些报价词条，无须加载设计室或模型。
export const themes=['variety','homeCategory','careCategory','pantry','toys'];
export const departments=['kitchen','homeware','care','beauty','pantry','toys'];
export const names={real_display:'displayWall',real_hook:'hookWall',real_center:'center',real_end:'end',real_table:'table',real_steps:'steps',real_round:'round',wall:'wallSingle',island:'doubleIsland',beauty:'makeupStand',toys:'toyStand'};
export const terms=[...new Set([...themes,...departments,...Object.values(names),
 'shopDesign','manualPlan','rackTotal','manualQty','manualNote','theme','spacing','tightAisle','minFacing',
 'wallUnits','fixtureUnits','checkout','departments','style','modern','wood','plannedQty','endOnly','cashTight','noFitCount','unlinkPlan',
 'color','accent','levelCount','deckCount','hookInfo','racksOnly','noStock','askedQty','qtyDelta','checkPlanQty','checkUnits','noQty','roundGap','roundTight'])];
