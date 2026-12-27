// 询价页只需要这些报价词条，无须加载设计室或模型。
export const themes=['variety','homeCategory','careCategory','stationery','toys'];
export const departments=['kitchen','homeware','care','beauty','stationery','toys','unassigned'];
export const names={cad_round:'round',cad_table:'cadTable',cad_wall:'wallSingle',cad_island:'doubleIsland',cad_acrylic:'cadAcrylic',real_display:'displayWall',real_hook:'hookWall',real_center:'center',real_end:'end',real_table:'table',real_steps:'steps',real_round:'round',wall:'wallSingle',island:'doubleIsland',beauty:'makeupStand',toys:'toyStand'};
export const products={bowl:'bowls',lidded:'storage',wash:'shampoo',compact:'compactCase'};
names.cad_mixed_wall='hookWall';
names.cad_mixed_island='mixedIsland';
names.cad_stationery='stationeryTable';
names.cad_color='colorTable';
export const productTerms=[
 ...Object.values(products),'mug','flask','basket','towel','cleaner','pump','perfume','cream','lipstick',
 'gift','bear','duck','pocketCup','organizer','travel','roadster','notebook','pencilBox','penCase'];
export const terms=[...new Set([...themes,...departments,...Object.values(names),...productTerms,
 'depthShort','heightShort','checkSpace','assumedRoom','roomHint','frontMiddle','frontLeft','frontRight',
 'cadSection','cadCounts','cadQuote','cadChecked','cadConflict','cadLoose','cadMissed','cadAuto','cadOriginal','cadDetailed',
 'leftZone','rightZone','lowerFloor','upperFloor','insideEstimate','salesReported','revisedPlan','boundaryEdited',
 'reserveTill','orderTill','suggestedStock','omittedChanges','candidateCount','excludedCount',
 'heightEstimate','clearHeight','paperHeight','entryProposed','entryChecked','swingDepth','tierMeasure','tierGuess','endAccessory','fromPlan','defaultSize',
 'noteLimit','refreshNote','exportEdition','stockScope','stockAdvice','departmentCount','hungSku','hangMode','bothMode','hookLine','quoteCopy','quoteCopied','copyManually',
 'planHide','planExcess','pickAll','pickReady','pickReview','pickQuantity',
 'rackConflict','racksExtra','rackKeep','rackPark','rackSkip','rackParked','rackSkipped','rackRestore','rackUndoSkip',
 'rackConflictOne','rackParkedOne','rackSkippedOne','departmentCountOne',
 'planView','planMemo','planSubmitText','planRemaining','planChanged',
 'editDesign','backInquiry','editSession','cannotEdit','updateDesign','planUpdated','mergePlan','keepCurrent',
 'keepPlanText','planImport','reviewEditedPlan',
 'shopDesign','manualPlan','rackTotal','manualQty','manualNote','theme','spacing','tightAisle','minFacing',
 'wallUnits','fixtureUnits','checkout','departments','style','modern','wood','plannedQty','endOnly','cashTight','noFitCount','unlinkPlan',
 'color','accent','levelCount','deckCount','hookInfo','mixedEstimate','racksOnly','noStock','askedQty','qtyDelta','checkPlanQty','checkUnits','noQty','roundGap','roundTight'])];
