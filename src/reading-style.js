module.exports = `.bm-orrery{--paper:#fff8e6;--ink:#27354d;--gold:#edca80;--gap:clamp(24px,4vw,88px);--rail:clamp(136px,18vh,202px);--bar:72px;position:fixed;inset:0;z-index:2147483200;display:block;background:#455369;isolation:isolate;overflow:hidden;color:var(--paper);font:15px/1.45 "Microsoft YaHei UI","Microsoft YaHei",sans-serif;letter-spacing:.02em;-webkit-app-region:no-drag;user-select:none;outline:0;color-scheme:dark;container-type:size}
.bm-orrery *{box-sizing:border-box;-webkit-app-region:no-drag}
.bm-orrery [hidden]{display:none!important}
.bm-orrery canvas,.bm-orrery .orr-wash{position:absolute;inset:0;width:100%;height:100%;display:block}
.bm-orrery canvas{cursor:grab;touch-action:none}
.bm-orrery canvas:active{cursor:grabbing}
.bm-orrery .orr-wash{pointer-events:none;background:linear-gradient(90deg,#111c31e6 0%,#1d293ec9 27%,#1723344d 44%,transparent 59%),linear-gradient(180deg,#17182ab0,transparent 16%,transparent 65%,#1217278c 79%,#101625 100%)}
.bm-orrery button,.bm-orrery input[type=search]{all:unset;box-sizing:border-box;font:inherit;letter-spacing:inherit;color:inherit;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;min-height:38px;padding:7px 12px;white-space:nowrap;transition:color .17s,background-color .17s,transform .23s;line-height:1.35;box-shadow:none}
.bm-orrery button svg,.bm-orrery svg{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.6;width:19px;height:19px;flex-shrink:0}
.bm-orrery button:not(:disabled):hover{color:#ffdc95;background:#fff1c017}
.bm-orrery button:disabled{opacity:.43;cursor:default}
.bm-orrery button:focus-visible,.bm-orrery input:focus-visible{outline:2px solid #ffd68c;outline-offset:2px}
.bm-orrery .orr-top,.bm-orrery .orr-bar,.bm-orrery .orr-actions,.bm-orrery .orr-tools,.bm-orrery .orr-key,.bm-orrery .orr-head{display:flex;align-items:center;gap:10px}
.bm-orrery .orr-top{position:absolute;top:0;inset-inline:0;height:var(--bar);padding:0 var(--gap);border-bottom:1px solid #ffe7b938;background:linear-gradient(180deg,#101728b5,#151c2b77);backdrop-filter:blur(12px);z-index:5}
.bm-orrery .orr-top button{border-radius:4px}
.bm-orrery .orr-brand{font:600 22px/1.2 "Source Han Serif SC","SimSun",serif;letter-spacing:.14em;margin-right:auto;display:flex;align-items:center;gap:13px}
.bm-orrery .orr-brand svg{width:31px;height:31px;color:var(--gold);stroke-width:1}
.bm-orrery .orr-search{display:flex;align-items:center;gap:4px;background:#0d192955;padding-left:12px;border:1px solid #f8e6c252;border-radius:4px;color:#fdf4dc}
.bm-orrery input[type=search]{width:clamp(146px,18vw,320px);cursor:text;justify-content:start;min-height:36px}
.bm-orrery input::placeholder{color:#ebe0cdbc}
.bm-orrery .orr-blurb{position:absolute;top:var(--bar);bottom:var(--rail);left:var(--gap);width:41%;display:flex;flex-direction:column;justify-content:center;align-items:start;gap:clamp(9px,1.7vh,21px);pointer-events:none}
.bm-orrery .orr-blurb button,.bm-orrery .orr-blurb .orr-actions{pointer-events:auto}
.bm-orrery .orr-book{position:relative;height:min(36vh,27vw);aspect-ratio:.702;border:1px solid #fde9ab96;box-shadow:-10px 12px 28px #090d204a,0 22px 70px #08182b55;transform:perspective(1000px) rotateY(12deg) rotateZ(-3deg);margin:0 0 6px 12px;background:#374c66;cursor:pointer;pointer-events:auto}
.bm-orrery .orr-book:before{content:"";position:absolute;top:1px;bottom:-1px;left:-10px;width:10px;transform:skewY(-24deg);background:linear-gradient(90deg,#97744c,#362641 30%,#634453 68%,#ad8b63);border-radius:4px 0 0 3px;box-shadow:inset 0 16px 0 -13px #fed68b,inset 0 -15px 0 -12px #fed68b}
.bm-orrery .orr-book:after{content:"";position:absolute;inset:0;background:linear-gradient(98deg,#17121e35,transparent 6%,#ffedc025 16%,transparent 47%);box-shadow:inset 0 0 0 4px #fff3d322;pointer-events:none}
.bm-orrery .orr-cover{height:100%;width:100%;display:block;overflow:hidden;position:relative;isolation:isolate;background:radial-gradient(ellipse at top right,#6d9aa6,#324157 70%);color:#fff0c7}
.bm-orrery .orr-cover img{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:cover;max-width:none;max-height:none;border-radius:0}
.bm-orrery .orr-cover em{font:600 1.08em/1.5 SimSun,serif;position:absolute;inset:8%;display:grid;place-items:center;word-break:break-all;white-space:normal;overflow:hidden;padding:6px;border:1px solid #ebd59e88}
.bm-orrery .orr-key{color:var(--gold);font-weight:600;font-size:13px;letter-spacing:.09em;max-width:100%;overflow:hidden}
.bm-orrery .orr-key:before{content:"";width:24px;height:1px;background:currentColor}
.bm-orrery .orr-title{font:700 clamp(27px,3vw,52px)/1.22 "Source Han Serif SC","Songti SC",SimSun,serif;letter-spacing:.035em;text-wrap:balance;overflow-wrap:anywhere;text-shadow:0 2px 14px #1115254d;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bm-orrery .orr-info{font-size:15px;line-height:1.6;max-width:100%;color:#f2ecdc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bm-orrery .orr-actions{gap:9px;flex-wrap:wrap}
.bm-orrery .orr-actions button{min-height:42px;padding:10px 19px;border-radius:3px;border:1px solid #ffecd581;color:#fff5e3;background:#14223a72}
.bm-orrery .orr-actions .orr-primary,.bm-orrery .orr-actions .orr-primary:not(:disabled):hover{background:#f6dda2;color:#3c2b24;border-color:#fbe4ad;font-weight:700}
.bm-orrery .orr-actions button:not(:disabled):hover{transform:translateY(-2px);filter:brightness(1.09)}
.bm-orrery .orr-tools{position:absolute;bottom:calc(var(--rail) + 16px);right:var(--gap);justify-content:end;max-width:52%;gap:1px;background:#172137db;backdrop-filter:blur(14px);padding:4px;border:1px solid #ecd6a666;border-radius:4px}
.bm-orrery .orr-tools button{font-size:14px}
.bm-orrery .orr-tools [data-act=draw]{color:#ffdf96;font-weight:600}
.bm-orrery .orr-bar{position:absolute;bottom:0;inset-inline:0;height:var(--rail);padding:12px var(--gap) 19px;gap:18px;background:linear-gradient(#171b2be3,#0d1424fa);border-top:1px solid #e7ce9d77;backdrop-filter:blur(14px)}
.bm-orrery .orr-bar>button{padding:9px;min-width:36px}
.bm-orrery .orr-bar>button svg{height:29px;width:29px}
.bm-orrery .orr-track{display:flex;flex:1;height:100%;min-width:0;gap:clamp(9px,1.25vw,22px);align-items:center;justify-content:center;perspective:1250px}
.bm-orrery .orr-track button,.bm-orrery .orr-pages button{display:flex;flex-direction:column;align-items:stretch;justify-content:start;gap:5px;min-width:0;min-height:0;position:relative;flex:1;max-width:calc(var(--rail)*.58);height:100%;padding:0;text-align:center}
.bm-orrery .orr-track button{transform:rotateY(12deg);transform-origin:left}
.bm-orrery .orr-track button:hover,.bm-orrery .orr-track button[aria-current=true]{transform:translateY(-7px) rotateY(0deg);color:#ffe2aa}
.bm-orrery .orr-track button[aria-current=true] .orr-cover{outline:2px solid #f4cc79;outline-offset:2px}
.bm-orrery .orr-track .orr-cover{flex:1;min-height:0;box-shadow:3px 4px 8px #0a0a15aa;border-radius:2px}
.bm-orrery .orr-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.bm-orrery .orr-pagination{position:absolute;right:var(--gap);bottom:5px;font:12px Georgia,serif;color:#f5d798;white-space:nowrap}
.bm-orrery .orr-hint{position:absolute;right:var(--gap);max-width:min(370px,41%);bottom:calc(var(--rail) + 79px);background:#16263de6;color:#fff4da;padding:12px 18px;border-left:2px solid #efc781;font-size:14px;pointer-events:none;line-height:1.65}
.bm-orrery .orr-shelf{position:absolute;z-index:3;left:0;top:var(--bar);bottom:0;width:min(61%,1060px);display:flex;flex-direction:column;gap:16px;padding:22px var(--gap);border-right:1px solid #f1c9878a;background:#142036f5;backdrop-filter:blur(18px)}
.bm-orrery .orr-head{justify-content:space-between;color:#ffdc98;font-size:17px}
.bm-orrery .orr-head button{color:#fff9e7;font-size:14px}
.bm-orrery .orr-filters{display:flex;flex-wrap:wrap;align-items:center;gap:3px;border-bottom:1px solid #fff4d533;padding-bottom:8px}
.bm-orrery .orr-filters button{font-size:14px;padding:6px 10px}
.bm-orrery .orr-filters [aria-pressed=true]{border-bottom:2px solid #f8d894;color:#f8d894}
.bm-orrery .orr-pages{display:grid;grid-template-columns:repeat(auto-fill,minmax(114px,1fr));gap:22px 16px;align-content:start;overflow:auto;overscroll-behavior:contain;padding:6px 10px 24px 3px;min-height:0;scrollbar-color:#bf945c66 transparent}
.bm-orrery .orr-pages button{align-self:start;flex:initial;max-width:none;height:auto;text-align:left}
.bm-orrery .orr-pages button .orr-cover{height:auto;aspect-ratio:.718}
.bm-orrery .orr-pages button:hover .orr-cover,.bm-orrery .orr-pages [aria-current=true] .orr-cover{outline:2px solid #f1ca80}
.bm-orrery .orr-pages .orr-label{font-size:14px}
.bm-orrery .orr-pages small{font-size:12px;color:#dac9a6}
.bm-orrery .orr-pages .orr-empty{grid-column:1/-1;color:#efe6d6;padding:22px 0}
.bm-orrery .orr-status{position:absolute;right:var(--gap);top:calc(var(--bar) + 15px);font-size:14px;color:white;background:#1b2437df;padding:9px 14px}
.bm-orrery .orr-status button{margin-left:10px;text-decoration:underline}
.bm-orrery .orr-hint{right:auto;left:calc(50% - 165px);bottom:calc(var(--rail) + 12px);max-width:310px}
@media(max-width:1230px){.bm-orrery .orr-hint{left:auto;right:var(--gap);bottom:calc(var(--rail) + 76px);max-width:38%}}
.bm-orrery .orr-pick{position:absolute;right:var(--gap);bottom:calc(var(--rail) + 75px);width:min(350px,45%);background:#fff6df;color:#2e3349;box-shadow:0 15px 50px #1b1b3855;border:1px solid #d4ad65;padding:16px}
.bm-orrery .orr-pick strong{font:700 19px SimSun,serif;display:block;margin:5px 10px 14px}
.bm-orrery .orr-pick button{width:100%;justify-content:space-between;border-top:1px solid #38415824;font-size:14px;min-height:42px}
.bm-orrery .orr-pick button:not(:disabled):hover{background:#c08e3917;color:#8a501f}
.bm-orrery .orr-pick .orr-mark{font-size:12px;color:#7f5631}
@media(max-height:750px){.bm-orrery{--rail:130px;--bar:60px}.bm-orrery .orr-blurb{gap:9px}.bm-orrery .orr-book{height:min(31vh,25vw)}.bm-orrery .orr-title{font-size:30px}}
@media(max-width:1000px){.bm-orrery .orr-top{gap:5px}.bm-orrery .orr-brand{font-size:18px}.bm-orrery .orr-top button{padding-inline:9px}.bm-orrery .orr-tools button{padding-inline:8px}.bm-orrery .orr-blurb{width:44%}.bm-orrery .orr-actions button{padding:8px 12px}.bm-orrery .orr-bar{gap:9px}.bm-orrery .orr-top button span{display:none}}
@media(max-width:820px){.bm-orrery{--gap:20px;--rail:142px}.bm-orrery .orr-tools{max-width:51%;flex-wrap:wrap}.bm-orrery .orr-tools button{font-size:13px;gap:4px}.bm-orrery .orr-tools button[data-act=home]{display:none}.bm-orrery .orr-tool-ico{display:none}.bm-orrery .orr-shelf{width:100%}.bm-orrery .orr-book{height:min(29vh,32vw)}.bm-orrery .orr-brand{font-size:16px;letter-spacing:.03em;gap:6px}.bm-orrery .orr-top button{padding:7px}.bm-orrery .orr-info{font-size:13px}.bm-orrery .orr-top{justify-content:space-between}.bm-orrery .orr-blurb{bottom:calc(var(--rail) + 50px)}}
@media(max-width:620px){.bm-orrery{--gap:12px;--bar:55px;--rail:128px}.bm-orrery .orr-brand{font-size:0}.bm-orrery .orr-brand svg{width:25px}.bm-orrery input[type=search]{width:118px;font-size:13px;padding:5px}.bm-orrery .orr-tools{max-width:none;right:auto;left:var(--gap);bottom:calc(var(--rail) + 7px)}.bm-orrery .orr-book{height:min(22vh,25vw)}.bm-orrery .orr-hint{max-width:88%}.bm-orrery .orr-pick{width:87%}.bm-orrery .orr-title{font-size:21px}.bm-orrery .orr-actions{gap:5px}.bm-orrery .orr-actions button{min-height:32px;font-size:13px}.bm-orrery .orr-bar>button{padding:0;min-width:18px}.bm-orrery .orr-blurb{gap:8px}.bm-orrery .orr-pages{grid-template-columns:repeat(auto-fill,minmax(98px,1fr))}.bm-orrery .orr-key:before{display:none}}
@media(max-height:560px){.bm-orrery{--rail:98px;--bar:49px}.bm-orrery .orr-blurb{gap:5px}.bm-orrery .orr-book{height:19vh}.bm-orrery .orr-key,.bm-orrery .orr-info{font-size:12px}.bm-orrery .orr-title{font-size:21px}.bm-orrery .orr-actions button{min-height:33px;padding:5px 9px;font-size:13px}.bm-orrery .orr-bar{padding-block:6px 12px}.bm-orrery .orr-tools{bottom:calc(var(--rail) + 5px)}}
.bm-orrery .orr-quiz{position:absolute;left:var(--gap);top:calc(var(--bar) + 4vh);width:clamp(340px,36vw,520px);max-width:calc(100% - var(--gap)*2);max-height:calc(92% - var(--bar));overflow:auto;border-block:1px solid #d6b47e;background:linear-gradient(132deg,#192c46f5,#202334ed);padding:clamp(16px,3vh,32px);box-shadow:0 13px 52px #0d142655}
.bm-orrery.orr-playing :is(.orr-blurb,.orr-bar,.orr-tools,.orr-search,[data-act=index]){display:none!important}
.bm-orrery .orr-question{font:600 18px/1.55 "Source Han Serif SC",SimSun,serif;color:#fff1cb;margin:10px 0 15px;overflow-wrap:anywhere}
.bm-orrery .orr-crop{height:clamp(135px,32vh,368px);width:100%;overflow:hidden;background:radial-gradient(ellipse at center,#273858,#162037);border:1px solid #b48e54}
.bm-orrery .orr-crop img{width:100%;height:100%;transform:scale(2.18);object-fit:cover;display:block;transition:transform .62s}
.bm-orrery .orr-crop.revealed img{transform:scale(1);object-fit:contain}
.bm-orrery .orr-options{display:flex;flex-direction:column;align-items:stretch;gap:5px;margin-top:16px}
.bm-orrery .orr-options button{border:1px solid #d1bb9659;justify-content:flex-start;background:#fff7dd09;width:100%;text-align:left;font-size:15px;min-height:42px;line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.bm-orrery .orr-options button:hover{background:#fff6dd20}
.bm-orrery .orr-mark{color:#ffda96;font-size:14px;padding:6px 0}
.bm-orrery .orr-track .orr-cover em{font-size:12px}
.bm-orrery .orr-top button[aria-pressed=true]{color:var(--gold);background:#fff1c017}
@media(max-width:820px){.bm-orrery .orr-quiz{width:min(49vw,375px)}.bm-orrery .orr-quiz .orr-crop{height:25vh}}
@media(max-width:550px){.bm-orrery .orr-quiz{width:calc(100% - 2*var(--gap))}}
@media(max-height:580px){.bm-orrery .orr-quiz{top:calc(var(--bar) + 8px);max-height:calc(100% - var(--bar) - 18px)}.bm-orrery .orr-crop{height:20vh}}
@media(prefers-reduced-motion:reduce){.bm-orrery *{transition:none!important;animation:none!important}}`;