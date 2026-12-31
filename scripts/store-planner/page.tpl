<!doctype html>
<html lang="{{LANG}}" dir="{{DIR}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; font-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0f766e">
<title>{{TITLE}} | Jabbar Sourcing</title>
<meta name="description" content="{{DESCR}}">
<link rel="icon" href="/assets/favicon-64.png">
<link rel="canonical" href="{{CANONICAL}}">
{{ALTERNATES}}
<meta property="og:title" content="{{TITLE}} | Jabbar Sourcing">
<meta property="og:description" content="{{DESCR}}">
<meta property="og:url" content="{{CANONICAL}}">
<meta property="og:type" content="website">
<meta property="og:image" content="https://www.jabbarsourcing.com/assets/store-planner/shop-v1.webp">
<link rel="stylesheet" href="/assets/store-planner/studio.min.css?v={{VERSION}}">
<script id="messages" type="application/json">{{MESSAGES}}</script>
<script type="module" src="/assets/store-planner/app.js?v={{VERSION}}"></script>
<link rel="modulepreload" href="/assets/store-planner/display-v1.js" fetchpriority="low">
<link rel="modulepreload" href="/assets/store-planner/lite-v1.js" fetchpriority="low">
<link rel="modulepreload" href="/assets/store-planner/products-v1.js" fetchpriority="low">
</head>
<body>
<header>
 <div class="container-wide head">
  <a class="brand" href="{{HOME}}" aria-label="{{t.home}}"><img src="/assets/jabbar-sourcing-mark-72.webp" alt="" width="38" height="38"><b dir="ltr">Jabbar Sourcing</b></a>
  <div class="header-actions">
   <select class="locale" aria-label="{{t.language}}">{{OPTIONS}}</select>
   <button disabled id="open-project" class="action"><svg aria-hidden="true" data-ic="copy"></svg>{{t.open}}</button>
   <input type="file" id="project-file" hidden accept=".json,application/json">
   <span class="privacy"><svg aria-hidden="true" data-ic="lock"></svg>{{t.localOnly}}</span>
   <button disabled id="export" class="main"><svg aria-hidden="true" data-ic="download"></svg>{{t.export}}</button>
  </div>
 </div>
 <div class="container-wide" id="export-process" hidden>
  <span role="status" id="export-stage"></span>
  <progress id="export-progress" aria-label="{{t.prepareGlb}}"></progress>
  <button class="action" type="button" id="cancel-export">{{t.cancel}}</button>
 </div>
</header>
<div id="loading" class="container-wide" role="status">
 <span>{{t.building}}</span><a href="{{PATH}}">{{t.reload}}</a>
 <progress id="building-progress" aria-label="{{t.building}}"></progress>
</div>
<main class="container-wide" inert>
 <div class="intro">
  <div><h1>{{t.heading}}</h1><small>{{t.subtitle}}</small></div>
  <div class="intro-actions">
   <button id="models" class="bare"><svg aria-hidden="true" data-ic="cube"></svg>{{t.models}}</button>
   <button id="samples" class="bare" aria-haspopup="dialog" aria-controls="samples-dlg"><svg aria-hidden="true" data-ic="copy"></svg>{{t.areaExamples}}<svg aria-hidden="true" data-ic="down"></svg></button>
   <button id="upload" class="action"><svg aria-hidden="true" data-ic="upload"></svg>{{t.upload}}</button>
   <button id="quote-plan" class="main" aria-haspopup="dialog" aria-controls="quote-review" aria-label="{{t.quotePlan}}">{{t.quote}}</button>
  </div>
  <input type="file" id="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf,.pdf,.png,.jpg,.jpeg,.webp">
 </div>
 <div class="local-info"><span><svg aria-hidden="true" data-ic="lock"></svg> {{t.uploadHint}}</span>
  <span id="draft-event" role="status" aria-atomic="true" hidden></span>
  <button id="draft-open" aria-haspopup="dialog" aria-controls="draft-manager" aria-describedby="draft-event" class="link">{{t.drafts}}</button>
 </div>
 <div class="notices">
 <div id="return-design" class="plan-notice" hidden>
  <span id="return-status" role="status"></span>
  <button id="cancel-return" type="button" class="action">{{t.backInquiry}}</button>
 </div>
 <div id="draft-notice" class="plan-notice" hidden>
  <div id="draft-info" role="status"></div>
  <button id="draft-resume" class="bare">{{t.resumeDraft}}</button>
  <button id="draft-dismiss" class="action">{{t.close}}</button>
 </div>
 <div id="save-choice" class="plan-notice" hidden>
  <div role="status">{{t.askResume}}</div>
  <button id="resume-copy" class="bare">{{t.resumeCopy}}</button>
  <button id="stay-paused" class="action">{{t.stayPaused}}</button>
 </div>
 <div id="file-alert" class="plan-notice" hidden tabindex="-1">
  <div role="alert"><strong id="file-active"></strong><div id="file-error"></div></div>
  <button id="retry-file" class="bare">{{t.pickAgain}}</button>
  <button id="keep-plan" class="action">{{t.useCurrent}}</button>
 </div>
 </div>
 <div class="workspace">
  <section class="drawing" id="preview" tabindex="-1" aria-label="{{t.preview}}">
   <div class="toolbar">
    <div id="views" class="segment" role="group" aria-label="{{t.viewSwitch}}">
     <button data-view="orbit" title="{{t.threeDimensional}}" aria-label="{{t.threeDimensional}}" aria-pressed="true"><i data-ic="cube"></i><span>{{t.threeDimensional}}</span><span class="short" aria-hidden="true">3D</span></button>
     <button data-view="inside" title="{{t.walk}}" aria-label="{{t.walk}}" aria-pressed="false"><i data-ic="eye"></i><span>{{t.walk}}</span><span class="short" aria-hidden="true">{{t.mapTour}}</span></button>
     <button data-view="plan" title="{{t.plan}}" aria-label="{{t.plan}}" aria-pressed="false"><i data-ic="map"></i><span>{{t.plan}}</span><span class="short" aria-hidden="true">{{t.mapFlat}}</span></button>
    </div>
    <button id="walk-gap" dir="ltr" hidden aria-label="{{t.locateAisle}}"></button>
    <div id="rack-tools"></div>
    <div class="tools">
     <button class="icon" id="reset-camera" aria-label="{{t.resetView}}" title="{{t.resetView}}"><i data-ic="reset"></i></button>
     <button class="icon" id="expand" aria-label="{{t.expand}}" title="{{t.expand}}" aria-pressed="false"><i data-ic="expand"></i></button>
    </div>
   </div>
   <div id="feedback" hidden>
    <div id="notes" role="status" hidden></div>
    <div class="find-clearance">
     <button id="review-notes" class="action" aria-expanded="false" aria-controls="notes">{{t.viewNotices}}</button>
     <button id="cad-locate" class="action" hidden>{{t.cadLocate}}</button>
     <button id="locate-aisle" class="action gap-link" hidden><i data-ic="map"></i><span></span></button>
     <button id="review-stock" class="action" aria-haspopup="dialog" hidden>{{t.stockCheck}}</button>
     <button id="locate-gap" class="action gap-link" hidden><i data-ic="map"></i><span></span></button>
     <button id="locate-obstacle" class="action gap-link" hidden><i data-ic="map"></i><span></span></button>
     <button id="fix-gap" class="action" aria-haspopup="dialog" hidden>{{t.fixGap}}</button>
    </div>
   </div>
   <div id="stage">
    <canvas id="view" tabindex="0" aria-label="{{t.viewGuide}}"></canvas>
    <canvas id="overlay" aria-hidden="true"></canvas>
    <div id="zone-guide" role="group" aria-label="{{t.exploreZones}}" hidden></div>
    <button id="zone-current" hidden aria-haspopup="dialog" aria-controls="stock-map" title="{{t.stockMap}}"><span></span><bdi dir="ltr"></bdi><i data-ic="map"></i></button>
    <canvas id="flat" tabindex="0" hidden aria-label="{{t.flatGuide}}"></canvas>
    <button id="plan-overview" class="overview-map" hidden aria-label="{{t.resetView}}" title="{{t.resetView}}"><canvas aria-hidden="true"></canvas></button>
    <span id="rack-hover" hidden></span>
    <div id="tools3d" class="control">
     <button id="zoom-in" class="icon" aria-label="{{t.zoomIn}}" title="{{t.zoomIn}}"><i data-ic="plus"></i></button>
     <button id="zoom-out" class="icon" aria-label="{{t.zoomOut}}" title="{{t.zoomOut}}"><i data-ic="minus"></i></button>
    </div>
    <div class="control" hidden id="walk" dir="ltr">
     <button data-walk="left" class="icon" aria-label="{{t.turnLeft}}"><i data-ic="left"></i></button>
     <button data-walk="forward" class="icon" aria-label="{{t.forward}}"><i data-ic="up"></i></button>
     <button data-walk="back" class="icon" aria-label="{{t.backward}}"><i data-ic="down"></i></button>
     <button data-walk="right" class="icon" aria-label="{{t.turnRight}}"><i data-ic="right"></i></button>
    </div>
    <div class="empty" id="empty" hidden></div>
    <button id="mobile-back" class="icon" hidden aria-label="{{t.collapse}}"><i data-ic="close"></i></button>
   </div>
   <div id="jump-bar">
    <button id="whole-store" hidden><i data-ic="reset"></i><span>{{t.backWhole}}</span></button>
    <button id="jump-open" aria-haspopup="dialog" aria-controls="navigator"><i data-ic="map"></i><span>{{t.mapJump}}</span></button>
    <button id="zone-more" class="bare" hidden></button>
    <div id="spots" role="group" aria-label="{{t.spots}}" hidden></div>
    <button id="spots-next" class="icon" aria-controls="spots" aria-label="{{t.mapSwipe}}" title="{{t.mapSwipe}}" hidden><i data-ic="right"></i></button>
    <button id="walk-toggle" class="icon" aria-controls="walk" aria-expanded="true" aria-label="{{t.mapKeys}}" title="{{t.mapKeys}}" hidden><i data-ic="grid"></i></button>
   </div>
   <button id="quote-preview-cta" class="main" aria-haspopup="dialog" aria-controls="quote-review">{{t.quotePlan}}</button>
   <div id="plan-bar" hidden>
    <button class="bare" data-stock-map aria-haspopup="dialog" aria-controls="stock-map"><i data-ic="numbers"></i><span>{{t.stockMap}}<bdi id="stock-selection" hidden></bdi></span></button>
    <span>{{t.hintPlan}}</span>
    <button id="located-quote" class="main" hidden aria-haspopup="dialog" aria-controls="quote-review"></button>
   </div>
   <button id="stock-return" class="bare" hidden>{{t.returnCheck}}</button>
   <small id="cover-reset" role="status" hidden>{{t.coverLost}}</small>
   <div class="guide" id="guide">
    <button id="movie" class="movie"><i data-ic="play"></i>{{t.playTour}}<span>{{t.duration}}</span></button>
    <span id="hint"></span>
    <button class="bare" aria-pressed="false" id="overlay-btn">{{t.showZones}}</button>
   </div>
   <div class="placement-row">
    <span id="plan-label"></span>
    <button id="quick-edit" class="bare" aria-controls="quick-panel" aria-haspopup="dialog">{{t.area}}</button>
    <button id="add-rack" class="bare" aria-haspopup="dialog"><i data-ic="plus"></i>{{t.addRack}}</button>
    <button id="quick-stock" class="bare" aria-controls="stock-check" aria-haspopup="dialog">{{t.stockCheck}}</button>
    <button id="undo-placement" class="action" hidden aria-label="{{t.undo}}" title="{{t.undo}}"><i data-ic="undo"></i><span>{{t.undo}}</span></button>
   </div>
   <div class="meter" aria-label="{{t.estimates}}">
    <div><span>{{t.wallUnits}}</span><strong id="wall-n"></strong></div>
    <div><span id="isle-label">{{t.gondolas}}</span><strong id="isle-n"></strong></div>
    <div><span>{{t.checkout}}</span><strong id="cash-n"></strong></div>
    <div><span>{{t.frontage}}</span><strong id="lining"></strong> m</div>
   </div>
  </section>
  <aside>
   <div class="side-head"><h2>{{t.settings}}</h2><button id="undo-design" class="action" hidden>{{t.undo}}</button><button class="action" id="start-over"><i data-ic="reset"></i><span id="reset-text">{{t.reset}}</span></button></div>
   <button id="calibrate" aria-describedby="calibrate-help">
    <canvas id="thumb" width="230" height="170"></canvas>
    <span class="source-label"><small id="source-type"></small><b id="source-name"></b><span class="edit-link">{{t.editPlan}}<i data-ic="edit"></i></span></span>
   </button>
   <span id="calibrate-help" hidden>{{t.calibrate}}</span>
   <div id="cad-result" hidden></div>
   <div class="field-pair">
    <label>{{t.area}} <span class="input-unit"><input id="area" type="text" inputmode="decimal" required value="120" aria-describedby="area-basis area-info"><span>m²</span></span></label>
    <label>{{t.theme}}<select id="theme"></select></label>
   </div>
   <div id="area-info" aria-live="polite"></div>
   <p id="area-change" class="warn" role="status" hidden></p>
   <div id="area-actions" role="group" aria-label="{{t.area}}" hidden>
    <button id="apply-area" class="main" hidden>{{t.applyArea}}</button>
    <button id="restore-area" class="quiet" hidden>{{t.restoreArea}}</button>
   </div>
   <div id="area-basis" dir="auto">{{t.areaRange}}</div>
   <button id="reset-scale" class="action" hidden>{{t.resetScale}}</button>
   <button id="restore-initial" class="bare" hidden></button>
   <label>{{t.series}}<select id="series">
    <option value="real">{{t.mixed}}</option>
    <option value="center">{{t.center}}</option>
    <option value="end">{{t.end}}</option>
    <option value="table">{{t.table}}</option>
    <option value="steps">{{t.steps}}</option>
    <option value="round">{{t.round}}</option>
    <option value="classic">{{t.classic}}</option>
   </select></label>
   <label id="fronts-box">{{t.fronts}}<select id="fronts"><option value="mix">{{t.mixedWalls}}</option><option value="display">{{t.shelfWalls}}</option><option value="hook">{{t.pegWalls}}</option></select></label>
   <label id="strategy-field" hidden>{{t.layoutGoal}}<select id="strategy"><option value="balanced">{{t.balanced}}</option><option value="capacity">{{t.capacity}}</option><option value="experience">{{t.experience}}</option></select></label>
   <button id="compare-goals" class="action" aria-haspopup="dialog" aria-controls="layout-options" hidden>{{t.compareTargets}}</button>
   <div class="label-text" id="axis">{{t.orientation}}</div>
   <div class="segment" role="group" aria-labelledby="axis" id="directions">
    <button data-dir="smart">{{t.smartAxis}}</button>
    <button data-dir="along"><i data-ic="along"></i>{{t.along}}</button><button data-dir="across"><i data-ic="across"></i>{{t.across}}</button>
   </div>
   <label class="range" for="gap">{{t.spacing}} <output for="gap" id="gap-n"></output></label>
   <input id="gap" type="range" min="90" step="5" max="180" value="120" aria-describedby="gap-measured">
   <div class="scale"><small>{{t.compact}}</small><small>{{t.spacious}}</small></div>
   <button id="gap-measured" class="bare" hidden></button>
   <button id="gap-round" class="bare" hidden></button>
   <div class="switches">
    <label><input id="walls" type="checkbox" role="switch" checked>{{t.wallUnitsShort}}</label>
    <label><input id="cash" type="checkbox" role="switch" checked>{{t.checkout}}</label>
   </div>
   <div class="switches display-option"><label><input type="checkbox" role="switch" id="exhibits">{{t.displays}}</label></div>
   <div id="peg-control" hidden>
    <div class="switches display-option"><label><input type="checkbox" role="switch" id="show-pegs">{{t.showPegs}}</label></div>
    <button class="bare" id="pack-open" aria-haspopup="dialog">{{t.packTrial}}</button>
    <small id="pack-status"></small>
   </div>
   <label class="material">{{t.style}}<select id="style"><option value="modern">{{t.modern}}</option><option value="warm">{{t.wood}}</option></select></label>
   <button id="review-plan" class="bare"><canvas id="mini-map" width="280" height="184" aria-hidden="true"></canvas><span>{{t.preview}}<small id="mini-stats"></small></span></button>
  </aside>
 </div>
 <section class="inventory">
  <div class="inventory-title"><h2>{{t.departments}}</h2><span id="count-total"></span></div>
  <div id="categories"></div>
  <div class="inventory-actions">
   <button id="check-stock" class="action" aria-haspopup="dialog">{{t.stockCheck}}</button>
   <button id="details-button" class="action">{{t.details}}<i data-ic="right"></i></button>
   <button id="quote-list" class="main">{{t.quotePlan}}</button>
  </div>
 </section>
 <p class="footnote"><span id="scale-tip"></span> {{t.frontageHint}}</p>
 <p class="fallback-note" id="fallback" hidden>{{t.noWebgl}}</p>
</main>
<footer class="container-wide planner-footer">
 <a href="{{HOME}}">{{t.home}}</a>
 <a href="{{HOME}}website-privacy-policy.html" target="_blank" rel="noopener noreferrer">{{t.privacy}}</a>
 <select class="locale site-footer-language-select" aria-label="{{t.language}}">{{OPTIONS}}</select>
 <a href="{{HOME}}inquiry/" target="_blank" rel="noopener noreferrer" class="link main">{{t.quote}}</a>
</footer>

<dialog id="zone-picker" aria-labelledby="zone-title">
 <div class="modal-title"><h2 id="zone-title">{{t.exploreZones}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="jump-picker" id="zone-choices"></div>
</dialog>

<dialog id="navigator" aria-labelledby="navigator-title">
 <div class="modal-title"><h2 id="navigator-title">{{t.mapJump}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="jump-grid">
  <div class="jump-search">
   <label for="jump-number">{{t.rackNumber}} <bdi id="jump-range"></bdi></label>
   <input id="jump-number" type="text" inputmode="numeric" autocomplete="off" dir="ltr" aria-describedby="jump-name" maxlength="10" enterkeyhint="go">
   <span id="jump-name" role="status"></span>
   <button id="jump-recent" class="bare" aria-controls="jump-number" hidden>{{t.lastRack}} <bdi dir="ltr"></bdi></button>
   <div>
    <button class="main" id="jump-plan"><i data-ic="map"></i>{{t.plan}}</button>
    <button class="bare" id="jump-orbit"><i data-ic="cube"></i>{{t.threeDimensional}}</button>
   </div>
  </div>
  <div class="jump-map">
   <canvas id="jump-canvas" aria-label="{{t.layout}}"></canvas>
   <span id="jump-here" hidden>{{t.mapHere}}</span>
  </div>
  <div class="jump-picker">
   <strong>{{t.spots}}</strong>
   <div id="jump-zones"></div>
  </div>
 </div>
</dialog>
<dialog id="layout-progress" aria-labelledby="phase-label">
 <strong id="phase-label" role="status"></strong>
 <progress id="layout-meter" max="4" aria-labelledby="phase-label"></progress>
 <button data-close class="bare">{{t.cancel}}</button>
</dialog>
<dialog id="quick-panel" aria-labelledby="quick-title">
 <div class="modal-title"><h2 id="quick-title">{{t.settings}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div id="quick-fields"></div>
 <button class="bare" data-close>{{t.preview}}</button>
</dialog>
<dialog id="draft-manager" aria-labelledby="draft-title">
 <div class="modal-title"><h2 id="draft-title">{{t.drafts}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <label class="stock-filter"><input type="checkbox" id="draft-enabled">{{t.autoSave}}</label>
 <p>{{t.draftPolicy}}</p>
 <p id="draft-status" role="status"></p>
 <div id="draft-list"></div>
</dialog>
<dialog id="samples-dlg" aria-labelledby="samples-h">
 <div class="modal-title"><h2 id="samples-h">{{t.areaExamples}}</h2><button data-close class="icon" aria-label="{{t.cancel}}"><i data-ic="close"></i></button></div>
 <div id="fresh-room">
  <p id="fresh-hint">{{t.areaPrompt}}</p>
  <label>{{t.area}} <span class="input-unit"><input id="fresh-area" type="text" inputmode="decimal" autocomplete="off" aria-describedby="fresh-hint fresh-error"><span>m²</span></span></label>
  <button type="button" id="fresh-build" class="main">{{t.generateArea}}</button>
  <details id="room-details">
   <summary>{{t.roomOptional}}</summary>
   <div class="room-inputs">
    <label>{{t.shopWidth}}<span class="input-unit"><input id="room-width" type="text" inputmode="decimal" placeholder="{{t.smartAxis}}" autocomplete="off"><span>m</span></span></label>
    <label>{{t.doorWidth}}<span class="input-unit"><input id="room-door" type="text" inputmode="decimal" placeholder="{{t.smartAxis}}" autocomplete="off"><span>m</span></span></label>
    <label>{{t.entrance}}<select id="room-side"><option value="0">{{t.frontMiddle}}</option><option value="-1">{{t.frontLeft}}</option><option value="1">{{t.frontRight}}</option></select></label>
    <label>{{t.layoutGoal}}<select id="fresh-strategy"></select></label>
   </div>
   <output id="room-size" dir="ltr" for="room-width fresh-area"></output>
  </details>
  <p id="fresh-error" class="warn" role="alert"></p>
 </div>
 <h3>{{t.chooseExample}}</h3>
 <div id="sample-list" class="option-list"></div>
 <button class="link" id="sample-download"><i data-ic="download"></i>{{t.downloadSample}}</button>
</dialog>
<dialog id="edit" aria-labelledby="edit-title">
 <div class="modal-title"><h2 id="edit-title">{{t.reviewDrawing}}</h2><button class="icon" data-close aria-label="{{t.cancel}}"><i data-ic="close"></i></button></div>
 <div class="edit-grid">
  <div class="blueprint">
   <div class="edit-tools">
    <div class="segment" id="modes" role="group" aria-label="{{t.planTools}}">
     <button data-mode="edge">{{t.outline}}</button><button data-mode="door">{{t.entrance}}</button><button data-mode="block">{{t.keepClear}}</button>
    </div>
    <div class="blue-controls">
     <button id="blue-plus" class="icon" aria-label="{{t.planZoomIn}}"><i data-ic="plus"></i></button>
     <button id="blue-minus" class="icon" aria-label="{{t.planZoomOut}}"><i data-ic="minus"></i></button>
     <button id="blue-reset" class="icon" aria-label="{{t.centerPlan}}"><i data-ic="reset"></i></button>
    </div>
    <button id="undo" class="icon" aria-label="{{t.undoEdit}}" title="{{t.undo}}"><i data-ic="undo"></i></button>
    <button id="redo" class="icon" aria-label="{{t.redoEdit}}" title="{{t.redoEdit}}" disabled><i data-ic="undo"></i></button>
   </div>
   <div class="planbox">
    <canvas id="map" tabindex="0" aria-label="{{t.mapHint}}"></canvas>

   </div>
   <p id="tips"></p>
   <div class="edit-actions">
    <button class="action" id="crop" aria-pressed="false">{{t.crop}}</button>
    <button class="action" id="redraw">{{t.redraw}}</button>
    <button class="action" id="clear-blocks">{{t.clearBlocks}}</button>
    <button class="action" id="auto"><i data-ic="scan"></i>{{t.rescan}}</button>
   </div>
  </div>
  <div class="edit-side">
   <div id="origin-label"></div>
   <div id="excluded-panel" hidden>
    <p id="excluded-areas" class="warn" role="status" hidden></p>
    <button id="crop-zone" class="action">{{t.cropZone}}</button>
   </div>
   <div id="cad-tools" hidden>
    <label>{{t.cadPart}}<select id="cad-part" dir="auto"></select></label>
    <label>{{t.cadMode}}<select id="cad-mode"><option value="original">{{t.cadOriginal}}</option><option value="auto">{{t.cadAuto}}</option></select></label>
    <button id="compare-layouts" class="action" aria-haspopup="dialog" aria-controls="layout-options">{{t.compareDesigns}}</button>
    <small id="layout-delta" role="status" hidden></small>
    <p id="cad-info" role="status"></p>
    <label>{{t.clearHeight}}<span class="input-unit"><input id="clear-height" inputmode="decimal" type="text" autocomplete="off" aria-describedby="height-help edit-msg"><span>m</span></span></label>
    <small id="height-help"></small>
    <label id="till-field" hidden><span id="till-size"></span>
     <select id="till-choice">
      <option value="reserve">{{t.reserveTill}}</option><option value="order">{{t.orderTill}}</option><option value="ignore">{{t.skipTill}}</option>
     </select>
    </label>
    <div id="column-review" hidden>
     <p id="column-risk" class="warn" role="status" hidden></p>
     <button id="column-locate" class="action">{{t.cadLocate}}</button>
     <button id="column-remove" class="action" hidden>{{t.removeOverlap}}</button>
    </div>
    <label id="fit-models" hidden>{{t.fitModels}}
     <select id="match-models">
      <option value="auto">{{t.fitExact}}</option>
      <option value="display">{{t.fitExact}} · {{t.displayWall}}</option>
      <option value="hook">{{t.fitExact}} · {{t.hookWall}}</option>
      <option value="none">{{t.measuredModel}}</option>
     </select>
     <small id="match-notice"></small>
    </label>
    <div id="cad-candidates" hidden>
     <p class="warn" id="candidate-count" role="status"></p>
     <label><input id="accept-candidates" type="checkbox">{{t.confirmRows}}</label>
     <details id="rows-check">
      <summary>{{t.reviewRows}}</summary>
      <select id="candidate-row" aria-label="{{t.reviewRows}}"></select>
      <button class="action" id="row-locate">{{t.locate}}</button>
      <label><input type="checkbox" id="accept-row">{{t.acceptRow}}</label>
     </details>
    </div>
   </div>
   <p id="scan-status"></p>
   <button id="toggle-tilt" hidden class="action">{{t.rawAngle}}</button>
   <button id="toggle-axes" hidden class="action">{{t.retainAxes}}</button>
   <button id="ignore-guide" hidden class="action">{{t.ignoreLine}}</button>
   <label><span id="area-title">{{t.area}}</span> <span class="input-unit"><input id="target" inputmode="decimal" required autocomplete="off" type="text" placeholder="{{t.areaPlaceholder}}" aria-describedby="edit-msg scale-risk"><span>m²</span></span></label>
   <label>{{t.theme}}<select id="edit-theme"></select></label>
   <div id="area-extras" hidden>
    <div id="zone-thumbs" role="group" aria-label="{{t.cadPart}}" hidden></div>
    <p id="sheet-area" hidden></p>
    <p id="pending-zone-note" class="warn" hidden></p>
    <p id="scale-risk" class="warn" role="status" hidden></p>
    <button id="retain-scale" class="action" hidden></button>
    <button id="original-area" class="action" hidden>{{t.resetScale}}</button>
    <label>{{t.zoneRole}}<select id="zone-role"></select></label>
    <label>{{t.tradingArea}}<span class="input-unit"><input id="sales-area" type="text" inputmode="decimal" autocomplete="off" aria-describedby="sales-help edit-msg"><span>m²</span></span></label>
    <small id="sales-help">{{t.salesHelp}}</small>
   </div>
   <div class="entries">
    <label>{{t.opening}}<select id="entry-pick"></select></label>
    <label><span id="width-name">{{t.doorWidth}}</span><span class="input-unit"><input id="door-width" type="text" inputmode="decimal" autocomplete="off" aria-describedby="extent edit-msg"><span>m</span></span></label>
    <div id="entry-data" hidden>
     <label><input type="checkbox" id="entry-checked"> {{t.confirmWidth}}</label>
     <small id="swing-hint"></small>
    </div>
    <button id="main-entry" class="bare" hidden>{{t.makeEntrance}}</button>
    <button id="window-role" class="bare" hidden>{{t.markWindow}}</button>
    <button id="remove-exit" class="action" hidden>{{t.removeExit}}</button>
    <label id="glass-policy" hidden>{{t.frontageRule}}<select id="glass-use">
     <option value="clear">{{t.storefront}}</option>
     <option value="low">{{t.lowWindow}}</option>
     <option value="free">{{t.coverAllowed}}</option>
    </select></label>
    <label id="sill-box" hidden>{{t.sillHeight}}<span class="input-unit"><input id="sill" type="text" inputmode="decimal" aria-describedby="edit-msg" autocomplete="off"><span>m</span></span></label>
   </div>
   <p id="extent"></p>
   <p class="warn" id="edit-msg" role="alert"></p>
   <button id="locate-block" class="action" hidden>{{t.locateBlock}}</button>
   <button id="split-window" class="bare" hidden>{{t.splitWindow}}</button>
   <button id="join-glass" class="bare" hidden>{{t.joinGlass}}</button>
  </div>
 </div>
 <div class="edit-commit">
  <div id="verify-box" hidden><label><input id="verify-trace" type="checkbox"> {{t.confirmContour}}</label></div>
  <p class="quiet"><i data-ic="lock"></i>{{t.localDrawing}}</p>
  <button id="apply" class="main"><i data-ic="cube"></i><span id="apply-text">{{t.generate}}</span></button>
 </div>
</dialog>
<dialog id="stock-check" aria-labelledby="stock-title">
 <div class="modal-title"><h2 id="stock-title">{{t.stockCheck}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="stock-tools"><strong id="stock-result" role="status"></strong>
  <button id="stock-products" class="action" aria-expanded="false" aria-controls="unshown" hidden></button>
 </div>
 <div class="stock-query">
  <label><span>{{t.rackNumber}}</span><input type="search" id="stock-find" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="#" dir="ltr" aria-controls="stock-list"></label>
  <button id="stock-pending" class="action" aria-pressed="false" hidden></button>
  <button id="stock-unfit" class="action" aria-pressed="false" hidden></button>
  <button id="stock-alternate" class="action" aria-pressed="false" hidden></button>
 </div>
 <div id="unshown" tabindex="0" hidden></div>
 <div class="stock-tools">
  <label class="stock-filter"><input type="checkbox" id="issues-only">{{t.stockOnly}}</label>
  <button id="stock-next" class="bare" hidden>{{t.nextIssue}}</button>
 </div>
 <div id="stock-list" tabindex="0"></div>
 <button id="return-quote" class="main" data-close hidden>{{t.returnQuote}}</button>
</dialog>
<dialog id="details" aria-labelledby="detail-title">
 <div class="modal-title"><h2 id="detail-title">{{t.details}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="list-scroll" tabindex="0">
  <div id="parts"></div>
  <p id="parts-tip"></p>
 </div>
 <div class="detail-actions">
  <button class="bare" data-stock-map aria-haspopup="dialog" aria-controls="stock-map"><i data-ic="numbers"></i>{{t.stockMap}}</button>
  <button id="quote-details" class="main">{{t.quotePlan}}</button>
 </div>
</dialog>
<dialog id="stock-map" aria-labelledby="stock-map-title">
 <div class="modal-title">
  <div><h2 id="stock-map-title">{{t.stockMap}}</h2><small id="stock-map-context"></small></div>
  <button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button>
 </div>
 <div class="number-body">
  <section class="number-plan" aria-label="{{t.plan}}">
   <div class="number-toolbar">
    <div class="number-choice">
     <select id="number-filter" aria-label="{{t.stockFilter}}" title="{{t.stockFilter}}"></select>
     <span class="number-current" aria-hidden="true">
      <span><bdi id="number-name"></bdi><bdi id="number-count"></bdi></span>
      <i data-ic="down"></i>
     </span>
    </div>
    <button class="icon" id="number-out" aria-label="{{t.zoomOut}}"><i data-ic="minus"></i></button>
    <button class="icon" id="number-in" aria-label="{{t.zoomIn}}"><i data-ic="plus"></i></button>
    <button class="icon" id="number-reset" aria-label="{{t.resetView}}"><i data-ic="reset"></i></button>
    <select id="number-sort" aria-label="{{t.stockSort}}" hidden>
     <option value="number">{{t.rackNo}} ↑</option>
     <option value="most">{{t.quantity}} ↓</option>
     <option value="least">{{t.quantity}} ↑</option>
    </select>
   </div>
   <div id="number-product" hidden>
    <strong id="number-total"></strong>
    <button id="number-toggle" aria-controls="number-distribution" aria-expanded="false">
     <i data-ic="grid"></i><span>{{t.byLocation}}</span>
    </button>
    <button id="number-clear" class="icon" aria-label="{{t.clearProduct}}" title="{{t.clearProduct}}"><i data-ic="close"></i></button>
   </div>
   <div id="number-columns" aria-hidden="true" hidden><span>#</span><span>{{t.modelType}}</span><span>{{t.stockLevel}}</span><span>{{t.stockShare}}</span><span>{{t.quantity}}</span></div>
   <div class="number-pad">
    <canvas id="number-map" tabindex="0" aria-label="{{t.stockMap}}" aria-describedby="number-help"></canvas>
    <div id="number-distribution" hidden role="group" aria-labelledby="number-name number-total"></div>
   </div>
   <small id="number-help"><button class="bare" id="number-whole" hidden>{{t.wholeMap}}</button><b id="number-shown" hidden></b><span>{{t.stockMapHint}}</span></small>
  </section>
  <section class="number-panel" aria-label="{{t.stockByRack}}">
   <div class="number-picker">
    <button id="number-prev" class="icon" aria-label="{{t.stockBack}}"><i data-ic="left"></i></button>
    <label><span>{{t.rackNo}}</span><input id="number-find" type="search" inputmode="numeric" maxlength="7" dir="ltr" aria-label="{{t.rackNumber}}" autocomplete="off" aria-describedby="number-error"></label>
    <button id="number-next" class="icon" aria-label="{{t.stockForward}}"><i data-ic="right"></i></button>
   </div>
   <small role="status" id="number-error"></small>
   <div id="number-info" aria-live="polite" aria-atomic="true"></div>
   <div class="number-actions">
    <button class="bare" id="number-locate"><i data-ic="scan"></i>{{t.locate}}</button>
    <button class="bare" id="number-edit" aria-haspopup="dialog" aria-controls="shelf"><i data-ic="edit"></i>{{t.changeDisplay}}</button>
    <button class="main" id="number-quote" hidden aria-haspopup="dialog" aria-controls="quote-review"></button>
   </div>
   <small id="number-layer-hint" hidden>{{t.layerLinkHint}}</small>
   <div id="number-layers" tabindex="0" role="region" aria-label="{{t.stockLevelsList}}" aria-describedby="number-layer-hint"></div>
  </section>
 </div>
 <div class="number-downloads">
  <small role="status" id="number-status">{{t.stockLimit}}</small>
  <button class="bare" data-out="numbered" aria-label="{{t.stockMap}} · PNG">
   <i data-ic="download"></i><span class="number-full">{{t.stockMap}} · PNG</span>
   <span class="number-short">{{t.stockMapShort}} <bdi>PNG</bdi></span>
  </button>
  <button class="main" data-out="workbook" aria-label="{{t.prepBook}} · Excel">
   <i data-ic="grid"></i><span class="number-full">{{t.prepBook}} · Excel</span>
   <span class="number-short">{{t.prepBookShort}} <bdi>Excel</bdi></span>
  </button>
 </div>
</dialog>
<dialog id="quote-review" aria-labelledby="quote-title">
 <div class="modal-title"><h2 id="quote-title">{{t.quotePreview}}</h2>  <button id="read-quote" class="action" aria-haspopup="dialog" aria-controls="quote-reading">{{t.readQuote}}</button><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div id="quote-scope">
  <p id="quote-overview"></p>
  <div id="quote-options" role="radiogroup" aria-label="{{t.scope}}">
   <label><input type="radio" id="include-goods" name="scope" value="all"><span id="scope-label">{{t.stockScope}}</span></label>
   <label><input type="radio" id="only-racks" name="scope" value="racks"><span id="racks-label">{{t.racksOnly}}</span></label>
  </div>
 </div>
 <div class="list-scroll" tabindex="0">
  <small id="quote-source"></small>
  <p id="quote-expiry" role="status" class="warn" hidden></p>
  <small id="review-scope" class="warn" hidden>{{t.confirmScope}}</small>
  <p id="quote-cad" class="warn" hidden></p>
  <button id="quote-stock" class="action" hidden></button>
  <label class="stock-filter" hidden><input type="checkbox" id="attach-fit">{{t.attachFit}}</label>
  <small id="fit-limit" class="warn" role="status" hidden></small>
  <details id="quote-picks" hidden>
   <summary>{{t.pickTitle}} <bdi id="pick-count"></bdi></summary>
   <p id="pick-help"></p>
   <p id="pick-unsaved" role="status" class="warn" hidden>{{t.pickUnsaved}}</p>
   <div class="pick-search">
    <input id="pick-search" type="search" autocomplete="off" aria-label="{{t.pickSearch}}" placeholder="{{t.pickSearch}}">
    <button id="pick-selected" type="button" class="bare" aria-pressed="false">{{t.pickSelected}}</button>
   </div>
   <small id="pick-empty" role="status" hidden>{{t.pickNone}}</small>
   <div id="pick-options"></div>
  </details>
  <div id="pick-preview" hidden></div>
  <small id="pick-feedback" class="warn" role="status" hidden></small>
  <details id="quote-breakdown">
   <summary>{{t.details}} <bdi id="quote-types"></bdi></summary>
   <ul id="quote-items"></ul>
  </details>
  <textarea id="quote-summary" aria-labelledby="quote-title" aria-describedby="quote-privacy" rows="7" readonly></textarea>
 </div>
 <div id="quote-cart" role="region" aria-labelledby="cart-title" hidden>
  <div class="cart-head"><h3 id="cart-title">{{t.cartTitle}}</h3><bdi id="cart-count"></bdi></div>
  <div class="cart-totals">
   <div>{{t.cartFixtures}}<strong id="cart-fixtures"></strong></div>
   <div>{{t.cartGoods}}<strong id="cart-total" role="status"></strong></div>
  </div>
  <div id="cart-body" tabindex="0">
   <p id="cart-empty"></p>
   <div id="cart-facts"></div>
  </div>
 </div>
 <p id="quote-privacy">{{t.quotePrivacy}}</p>
 <div class="quote-actions">
  <div id="cart-sticky" role="status" hidden></div>
  <button id="quote-next" class="main">{{t.quoteGo}}</button>
  <button id="quote-copy" class="action"><i data-ic="copy"></i>{{t.quoteCopy}}</button>
 </div>
 <p id="handoff-status" role="status"></p>
 <a id="quote-manual" class="link action" href="{{HOME}}inquiry/" target="_blank" rel="noopener noreferrer" hidden>{{t.manualInquiry}}</a>
</dialog>
<dialog id="layout-options" aria-labelledby="comparison-title">
 <div class="modal-title"><h2 id="comparison-title">{{t.compareDesigns}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <p id="comparison-hint">{{t.compareHint}}</p>
 <div id="layout-cards"></div>
</dialog>
<dialog id="quote-reading" aria-labelledby="reading-title">
 <div class="modal-title"><h2 id="reading-title">{{t.quotePreview}}</h2><button class="icon" data-close aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div id="reading-content" tabindex="0"></div>
</dialog>
<dialog id="rack-choices" aria-labelledby="pick-title">
 <div class="modal-title"><h2 id="pick-title">{{t.chooseModel}}</h2><button data-close class="icon" aria-label="{{t.cancel}}"><i data-ic="close"></i></button></div>
 <div id="rack-candidates"></div>
</dialog>
<dialog id="pack-dialog" aria-labelledby="pack-title">
 <div class="modal-title"><h2 id="pack-title">{{t.packTrial}}</h2><button data-close class="icon" aria-label="{{t.cancel}}"><i data-ic="close"></i></button></div>
 <label>{{t.packItem}}<select id="pack-item" aria-describedby="pack-note"></select></label>
 <label>{{t.packMode}}<select id="pack-mode"><option value="shelf">{{t.shelfMode}}</option><option value="both">{{t.bothMode}}</option><option value="hang">{{t.hangMode}}</option></select></label>
 <div id="pack-inputs" hidden>
  <label>{{t.widthMm}}<input id="pack-w" inputmode="numeric" maxlength="3" dir="ltr"></label>
  <label>{{t.depthMm}}<input id="pack-d" inputmode="numeric" maxlength="3" dir="ltr"></label>
  <label>{{t.heightMm}}<input id="pack-h" inputmode="numeric" maxlength="3" dir="ltr"></label>
  <label>{{t.holeOffset}}<input id="pack-hole" inputmode="numeric" maxlength="2" dir="ltr"></label>
 </div>
 <p id="pack-note" role="status"></p>
 <small id="pack-hint">{{t.packHint}}</small>
 <button id="pack-apply" class="main">{{t.packApply}}</button>
</dialog>
<dialog id="shelf" aria-labelledby="shelf-title">
 <div class="modal-title"><h2 id="shelf-title">{{t.changeDisplay}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="shelf-body">
 <p id="shelf-info"></p>
 <button id="pack-rack" class="action" aria-haspopup="dialog" hidden>{{t.packTrial}}</button>
 <div class="rack-actions">
  <button id="front-open" class="bare" aria-haspopup="dialog"><i data-ic="eye"></i>{{t.frontView}}</button>
  <button id="move-rack" class="bare" aria-haspopup="dialog"><i data-ic="map"></i>{{t.moveRack}}</button>
  <button id="copy-rack" class="bare" aria-haspopup="dialog"><i data-ic="copy"></i>{{t.copyRack}}</button>
  <button id="delete-rack" class="bare">{{t.deleteRack}}</button>
 </div>
 <label id="same-size" hidden>{{t.swapShelf}}<select id="same-id"></select></label>
 <label>{{t.productGroup}}<select id="shelf-cat"></select></label>
 <label id="bulk-label">{{t.applyTo}}<select id="bulk-scope"></select></label>
 <div id="display-preview" aria-live="polite" hidden></div>
 <p id="stock-origin"></p>
 <button id="follow-theme" class="link" hidden>{{t.followTheme}}</button>
 <p id="one-only">{{t.oneOnly}}</p>
 </div>
 <button class="main" id="save-shelf">{{t.applyShelf}}</button>
</dialog>
<dialog id="position" aria-labelledby="position-title">
 <div class="modal-title"><h2 id="position-title">{{t.moveRack}}</h2><button data-close class="icon" aria-label="{{t.cancel}}"><i data-ic="close"></i></button></div>
 <div class="position-main">
  <div class="position-view">
   <canvas id="position-map" aria-label="{{t.placeHint}}" tabindex="0"></canvas>
   <button id="position-overview" class="overview-map" hidden aria-label="{{t.resetView}}" title="{{t.resetView}}"><canvas aria-hidden="true"></canvas></button>
   <div class="position-zoom">
    <button class="icon bare" id="position-plus" aria-label="{{t.zoomIn}}"><i data-ic="plus"></i></button>
    <button class="icon bare" id="position-minus" aria-label="{{t.zoomOut}}"><i data-ic="minus"></i></button>
    <button class="icon bare" id="position-reset" aria-label="{{t.resetView}}"><i data-ic="reset"></i></button>
   </div>
  </div>
  <div class="position-tools">
   <div id="section-hint" hidden>
    <strong id="section-pair"></strong>
    <div id="section-limit"></div>
    <button id="try-fewer" class="bare" aria-haspopup="dialog" hidden>{{t.tryFewer}}</button>
   </div>
   <div class="position-form">
    <label>{{t.modelType}}<select id="position-model"></select></label>
    <label>{{t.category}}<select id="position-cat"></select></label>
   </div>
   <output id="position-values" dir="ltr"></output>
   <div class="nudge" dir="ltr">
    <button data-nudge="-1,0" class="icon bare" aria-label="{{t.moveLeft}}"><i data-ic="left"></i></button>
    <button data-nudge="0,-1" class="icon bare" aria-label="{{t.moveUp}}"><i data-ic="up"></i></button>
    <button data-nudge="0,1" class="icon bare" aria-label="{{t.moveDown}}"><i data-ic="down"></i></button>
    <button data-nudge="1,0" class="icon bare" aria-label="{{t.moveRight}}"><i data-ic="right"></i></button>
    <select id="move-step" aria-label="{{t.moveStep}}"><option value=".01">1 cm</option><option value=".05" selected>5 cm</option><option value=".1">10 cm</option><option value=".5">50 cm</option></select>
   </div>
  </div>
 </div>
 <div class="position-check">
  <div><div id="position-note" role="status"></div><div id="position-impact" aria-live="polite" hidden></div></div>
  <button class="action" id="suggest-rack">{{t.bestPlace}}</button>
 </div>
 <div class="position-actions">
  <button class="bare" id="rotate-rack"><i data-ic="reset"></i>{{t.rotateRack}}</button>
  <button class="main" id="place-rack">{{t.placeRack}}</button>
 </div>
</dialog>
<dialog id="row-trial" aria-labelledby="row-trial-title">
 <div class="modal-title"><h2 id="row-trial-title">{{t.tryFewer}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div class="row-compare">
  <canvas id="rows-before" aria-label="{{t.keepRows}}"></canvas>
  <canvas id="rows-after" aria-label="{{t.tryFewer}}"></canvas>
 </div>
 <strong id="row-distances"></strong>
 <p id="row-changes"></p>
 <div class="position-actions">
  <button class="bare" id="keep-rows">{{t.keepRows}}</button>
  <button class="main" id="apply-fewer">{{t.applyFewer}}</button>
 </div>
</dialog>
<dialog id="closeup" aria-labelledby="front-title">
 <div class="modal-title"><h2 id="front-title">{{t.frontView}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div id="front-preview"></div>
 <div class="front-tools">
  <span id="front-caption"></span>
  <button id="front-minus" class="icon bare" aria-label="{{t.zoomOut}}"><i data-ic="minus"></i></button>
  <button id="front-plus" class="icon bare" aria-label="{{t.zoomIn}}"><i data-ic="plus"></i></button>
 </div>
 <div id="front-fit"></div>
 <small>{{t.frontHint}}</small>
</dialog>
<dialog id="lab" aria-labelledby="lab-h">
 <div class="modal-title"><h2 id="lab-h">{{t.library}}</h2>
  <div class="library-files"><button class="action" id="lib-open">{{t.loadLibrary}}</button><button class="action" id="lib-save">{{t.saveLibrary}}</button></div>
  <input id="lib-file" type="file" accept=".json,application/json" hidden><button data-close class="icon" aria-label="{{t.closeLibrary}}"><i data-ic="close"></i></button></div>
 <div class="model-grid">
  <div class="model-main">
   <div id="bench"><canvas id="model-preview" tabindex="0" aria-label="{{t.orbitHint}}"></canvas>
    <button id="bench-reset" class="icon" title="{{t.resetCamera}}" aria-label="{{t.resetCamera}}"><i data-ic="reset"></i></button>
    <span id="model-code"></span><span id="model-dim"></span>
   </div>
   <small id="trial-fit" role="status" hidden></small>
   <div class="model-tools">
    <button id="save-glb" class="bare"><i data-ic="download"></i>{{t.exportGlb}}</button>
    <button id="load-glb" class="bare"><i data-ic="upload"></i>{{t.importGlb}}</button>
    <input id="glb-file" type="file" accept=".glb" hidden>
   </div>
   <div class="model-tools native-row"><button class="main" id="native-pack">{{t.useSet}}</button><button class="action" id="light-pack">{{t.liteSet}}</button></div>
   <p id="model-note">{{t.importHint}}</p>
  </div>
  <div class="model-form">
   <label>{{t.chooseModel}}<select id="model-id"></select></label>
   <div class="dims">
    <label>{{t.widthMm}}<input id="size-w" inputmode="numeric" type="number" step="1" required></label>
    <label>{{t.depthMm}}<input id="size-d" inputmode="numeric" type="number" step="1" required></label>
    <label>{{t.heightMm}}<input id="size-h" inputmode="numeric" type="number" step="1" required></label>
   </div>
   <div class="row-model" id="level-box">
    <label id="level-value">{{t.levelsPerSide}}<input id="size-levels" type="number" inputmode="numeric" step="1" required></label>
    <label>{{t.trial}}<select id="trial"><option value="-1">{{t.emptyShelf}}</option></select></label>
   </div>
   <div class="row-model" id="finishes">
    <label>{{t.color}}<input id="size-color" type="color" value="#ffffff"></label>
    <label>{{t.accent}}<input id="size-accent" type="color" value="#aabbcc"></label>
   </div>
   <small id="model-info"></small>
   <button id="default-model" class="action">{{t.resetModel}}</button>
   <small>{{t.libraryHint}}</small>
  </div>
 </div>
 <p id="lab-error" role="alert" class="warn"></p>
 <div class="apply-set">
  <button data-close class="bare">{{t.cancel}}</button>
  <button id="commit-model" class="main">{{t.commit}}</button>
 </div>
</dialog>
<dialog id="output" aria-labelledby="export-title">
 <div class="modal-title"><h2 id="export-title">{{t.exports}}</h2><button data-close class="icon" aria-label="{{t.close}}"><i data-ic="close"></i></button></div>
 <div id="export-context"><bdi id="export-plan"></bdi><bdi id="edition-label"></bdi></div>
 <div id="exports">
  <div class="option-list export-models">
   <button data-out="store"><i data-ic="cube"></i><span><b>{{t.shopGlb}}</b><small>{{t.shopHelp}}</small><small id="store-size" dir="ltr"></small></span></button>
   <button data-out="kit" hidden><i data-ic="download"></i><span><b>{{t.allBatches}}</b><small id="batch-progress"></small><small id="kit-size" dir="ltr"></small></span></button>
   <button data-out="shell"><i data-ic="cube"></i><span><b>{{t.shellGlb}}</b><small>{{t.shellHelp}}</small></span></button>
  </div>
  <p id="export-limit" class="warn" role="status" hidden></p>
  <p id="batch-alert" class="warn" hidden>{{t.batchStale}}</p>
  <div class="option-list export-parts">
   <label id="batch-options" hidden>{{t.glbBatch}}<select id="export-batch"></select><small>{{t.batchHelp}}</small></label>
  <button data-out="portion" hidden><i data-ic="download"></i><span><b>{{t.batchDownload}}</b></span></button>
   <button data-out="manifest" hidden><i data-ic="copy"></i><span><b>{{t.batchManifest}}</b></span></button>
  </div>
  <div class="option-list export-stock">
   <button data-stock-map aria-haspopup="dialog" aria-controls="stock-map"><i data-ic="numbers"></i><span><b>{{t.stockMap}}</b><small>{{t.stockMapHelp}}</small></span></button>
   <button data-out="stockbook"><i data-ic="grid"></i><span><b>{{t.prepBook}} · Excel</b><small>{{t.prepHelp}}</small></span></button>
  </div>
  <div class="option-list export-other">
  <button data-out="project"><i data-ic="copy"></i><span><b>{{t.projectJson}}</b><small>{{t.projectHelp}}</small></span></button>
  <button data-out="film"><i data-ic="play"></i><span><b>{{t.tourVideo}}</b><small>{{t.videoHelp}}</small></span></button>
  <button data-out="sheet"><i data-ic="paper"></i><span><b>{{t.summaryImage}}</b><small>{{t.summaryHelp}}</small></span></button>
  <button data-out="current"><i data-ic="eye"></i><span><b>{{t.snapshot}}</b><small>{{t.snapshotHelp}}</small></span></button>
  <button data-out="plan"><i data-ic="map"></i><span><b>{{t.planImage}}</b><small>{{t.planHelp}}</small></span></button>
  <figure id="cover-box" hidden><canvas width="360" height="245" id="cover-preview" aria-hidden="true"></canvas><figcaption>{{t.coverPreview}}</figcaption></figure>
  </div>
  <p>{{t.exportHint}}</p>
 </div>
</dialog>
<dialog id="screening" aria-label="{{t.video}}">
 <div class="modal-title"><h2>{{t.videoTitle}}</h2><button data-close class="icon" id="close-film" aria-label="{{t.stopVideo}}"><i data-ic="close"></i></button></div>
 <canvas id="reel" width="1280" height="720"></canvas>
 <div id="player" dir="ltr">
  <button class="icon" aria-label="{{t.toggleVideo}}" id="toggle-film"><i data-ic="play"></i></button>
  <input id="playhead" type="range" min="0" max="34" value="0" step="0.025" aria-label="{{t.videoProgress}}">
  <output id="elapsed">0:00 / 0:34</output>
  <button id="render-film" class="main"><i data-ic="download"></i>{{t.saveVideo}}</button>
 </div>
 <p id="record-msg" role="status"></p>
</dialog>
<div id="notice" role="status" hidden></div>
<noscript>{{t.enableJs}}</noscript>
</body>
</html>
