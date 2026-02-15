"use strict";var $=Object.create;var S=Object.defineProperty;var V=Object.getOwnPropertyDescriptor;var L=Object.getOwnPropertyNames;var O=Object.getPrototypeOf,_=Object.prototype.hasOwnProperty;var D=(n,e)=>{for(var t in e)S(n,t,{get:e[t],enumerable:!0})},z=(n,e,t,s)=>{if(e&&typeof e=="object"||typeof e=="function")for(let o of L(e))!_.call(n,o)&&o!==t&&S(n,o,{get:()=>e[o],enumerable:!(s=V(e,o))||s.enumerable});return n};var w=(n,e,t)=>(t=n!=null?$(O(n)):{},z(e||!n||!n.__esModule?S(t,"default",{value:n,enumerable:!0}):t,n)),W=n=>z(S({},"__esModule",{value:!0}),n);var J={};D(J,{activate:()=>K,deactivate:()=>N});module.exports=W(J);var h=w(require("vscode"));var b=w(require("vscode")),y=class{constructor(e,t){this.extensionUri=e;this.apiService=t;this.conversationHistory=[];this.abortSignal={aborted:!1}}static{this.viewType="codingAgent.chatView"}resolveWebviewView(e,t,s){this.webviewView=e,e.webview.options={enableScripts:!0,localResourceRoots:[this.extensionUri]},e.webview.onDidReceiveMessage(async o=>{switch(o.type){case"chat":await this.handleChat(o.text,o.action||"chat");break;case"abort":this.abortSignal.aborted=!0;break;case"newChat":this.clearConversation();break;case"ready":this.checkBackendHealth();break}}),e.webview.html=this.getHtmlContent(e.webview),setTimeout(()=>this.checkBackendHealth(),1500)}async sendCodeAction(e,t,s,o){this.webviewView&&this.webviewView.show(!0);let d={explain:"Explain this code",fix:"Find and fix any bugs in this code",refactor:"Refactor this code for better quality",review:"Review this code and provide feedback",test:"Generate unit tests for this code",document:"Add documentation to this code"}[e]||`Perform ${e} on this code`;this.postMessage({type:"userMessage",text:d,code:t,language:s}),await this.handleChat(d,e,t,s,o)}updateHealthStatus(e){this.postMessage({type:"healthStatus",healthy:e})}clearConversation(){this.conversationHistory=[],this.postMessage({type:"clearChat"})}async handleChat(e,t,s,o,i){if(!s){let r=b.window.activeTextEditor;if(r){let g=r.selection;g.isEmpty||(s=r.document.getText(g),o=r.document.languageId,i=r.document.fileName)}}this.conversationHistory.push({role:"user",content:e}),this.abortSignal={aborted:!1},this.postMessage({type:"responseStart"});let p=b.workspace.getConfiguration("codingAgent").get("streamResponses",!0);try{let g=b.workspace.workspaceFolders?.[0]?.uri.fsPath||"",m={action:t,message:e,code:s,language:o,filePath:i,workspacePath:g,conversationHistory:this.conversationHistory.slice(0,-1)};if(p){let u=await this.apiService.stream(m,a=>{switch(a.type){case"text":this.postMessage({type:"responseChunk",text:a.content});break;case"tool_start":this.postMessage({type:"toolStart",tool:a.tool,args:a.args});break;case"tool_end":this.postMessage({type:"toolEnd",tool:a.tool,success:a.success,message:a.message}),a.success&&a.tool==="createFile"&&a.args&&this.openFileInEditor(a.args.filePath,g),a.success&&a.tool==="editFile"&&a.args&&this.openFileInEditor(a.args.filePath,g);break}},this.abortSignal);this.conversationHistory.push({role:"assistant",content:u})}else{let u=await this.apiService.execute(m);this.postMessage({type:"responseChunk",text:u.response}),this.conversationHistory.push({role:"assistant",content:u.response})}this.postMessage({type:"responseEnd"})}catch(r){let g=r.message||"Failed to get response from the agent";this.postMessage({type:"error",text:g}),this.conversationHistory.pop()}}async checkBackendHealth(){let e=await this.apiService.healthCheck();this.postMessage({type:"healthStatus",healthy:e})}async openFileInEditor(e,t){try{let s=require("path"),o=s.isAbsolute(e)?e:s.join(t,e),i=b.Uri.file(o),d=await b.workspace.openTextDocument(i);await b.window.showTextDocument(d,{preview:!1})}catch{}}postMessage(e){this.webviewView?.webview.postMessage(e)}getHtmlContent(e){return`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .header {
      display: flex; align-items: center; gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
      flex-shrink: 0;
    }
    .header-title { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.8; flex: 1; }
    .status-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: var(--vscode-testing-iconQueued);
      transition: background 0.3s;
    }
    .status-dot.connected { background: var(--vscode-testing-iconPassed, #4caf50); }
    .status-dot.disconnected { background: var(--vscode-testing-iconFailed, #f44336); }
    .quick-actions {
      display: flex; gap: 6px; padding: 8px 14px; flex-wrap: wrap;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.06));
      flex-shrink: 0;
    }
    .quick-action-btn {
      font-size: 11px; padding: 4px 10px; border-radius: 12px;
      border: 1px solid var(--vscode-button-secondaryBackground, rgba(255,255,255,0.15));
      background: transparent; color: var(--vscode-foreground); cursor: pointer;
      transition: all 0.15s; white-space: nowrap;
    }
    .quick-action-btn:hover {
      background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.1));
      border-color: var(--vscode-focusBorder, #007acc);
    }
    .messages {
      flex: 1; overflow-y: auto; padding: 14px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .messages::-webkit-scrollbar { width: 6px; }
    .messages::-webkit-scrollbar-track { background: transparent; }
    .messages::-webkit-scrollbar-thumb { background: var(--vscode-scrollbarSlider-background); border-radius: 3px; }
    .welcome { text-align: center; padding: 30px 20px; opacity: 0.6; }
    .welcome h3 { font-size: 15px; margin-bottom: 8px; font-weight: 600; }
    .welcome p { font-size: 12px; line-height: 1.5; }
    .message { display: flex; flex-direction: column; gap: 6px; animation: fadeIn 0.2s ease; }
    @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
    .message-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; opacity: 0.6; }
    .message-content { line-height: 1.6; word-wrap: break-word; overflow-wrap: break-word; }
    .message.user .message-content {
      background: var(--vscode-input-background, rgba(255,255,255,0.06));
      padding: 10px 14px; border-radius: 10px;
      border: 1px solid var(--vscode-input-border, rgba(255,255,255,0.1));
    }
    .message.assistant .message-content { padding: 2px 0; }
    .code-context { font-size: 11px; padding: 4px 8px; background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.06)); border-radius: 4px; display: inline-block; margin-bottom: 4px; opacity: 0.7; }
    .message-content p { margin-bottom: 8px; }
    .message-content p:last-child { margin-bottom: 0; }
    .message-content strong { font-weight: 600; }
    .message-content em { font-style: italic; }
    .message-content code {
      font-family: var(--vscode-editor-font-family, 'Fira Code', monospace);
      font-size: 0.9em; padding: 2px 5px; border-radius: 3px;
      background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.08));
    }
    .message-content pre {
      margin: 10px 0; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
    }
    .code-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 12px; font-size: 11px;
      background: var(--vscode-titleBar-activeBackground, rgba(255,255,255,0.04));
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.08));
    }
    .code-lang { opacity: 0.6; text-transform: uppercase; letter-spacing: 0.5px; }
    .copy-btn { font-size: 11px; padding: 2px 8px; border: none; border-radius: 4px; background: transparent; color: var(--vscode-foreground); cursor: pointer; opacity: 0.6; transition: opacity 0.15s; }
    .copy-btn:hover { opacity: 1; }
    .message-content pre code {
      display: block; padding: 12px; overflow-x: auto; font-size: 12px; line-height: 1.5;
      background: var(--vscode-textCodeBlock-background, rgba(0,0,0,0.2)); border-radius: 0;
    }
    .message-content ul, .message-content ol { padding-left: 20px; margin: 6px 0; }
    .message-content li { margin: 3px 0; }
    .message-content h1, .message-content h2, .message-content h3, .message-content h4 { margin: 12px 0 6px; font-weight: 600; }
    .message-content h1 { font-size: 1.3em; }
    .message-content h2 { font-size: 1.2em; }
    .message-content h3 { font-size: 1.1em; }
    .message-content blockquote { border-left: 3px solid var(--vscode-focusBorder, #007acc); padding-left: 12px; margin: 8px 0; opacity: 0.8; }
    .message-content hr { border: none; border-top: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1)); margin: 12px 0; }
    .typing-indicator { display: flex; gap: 4px; padding: 8px 0; }
    .typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: var(--vscode-foreground); opacity: 0.3; animation: pulse 1.4s infinite; }
    .typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
    .typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
    @keyframes pulse { 0%, 80%, 100% { opacity: 0.3; transform: scale(1); } 40% { opacity: 0.8; transform: scale(1.2); } }
    .error-msg { padding: 10px 14px; border-radius: 8px; background: var(--vscode-inputValidation-errorBackground, rgba(255,0,0,0.1)); border: 1px solid var(--vscode-inputValidation-errorBorder, rgba(255,0,0,0.4)); font-size: 12px; color: var(--vscode-errorForeground, #f44336); }
    .input-area { padding: 10px 14px 14px; border-top: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1)); flex-shrink: 0; }
    .input-wrapper { display: flex; gap: 8px; align-items: flex-end; }
    #messageInput {
      flex: 1; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-input-foreground, var(--vscode-foreground));
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, rgba(255,255,255,0.15));
      border-radius: 8px; padding: 8px 12px; resize: none;
      min-height: 38px; max-height: 150px; outline: none; transition: border-color 0.15s;
    }
    #messageInput:focus { border-color: var(--vscode-focusBorder, #007acc); }
    #messageInput::placeholder { color: var(--vscode-input-placeholderForeground, rgba(255,255,255,0.35)); }
    .send-btn {
      width: 38px; height: 38px; border-radius: 8px; border: none;
      background: var(--vscode-button-background, #007acc); color: var(--vscode-button-foreground, #fff);
      cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: opacity 0.15s; flex-shrink: 0;
    }
    .send-btn:hover { opacity: 0.85; }
    .send-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .send-btn svg { width: 16px; height: 16px; }
    .stop-btn { background: var(--vscode-inputValidation-errorBackground, #c62828); }
    .input-hint { font-size: 11px; opacity: 0.5; margin-top: 6px; text-align: center; }
    .tool-action {
      display: flex; align-items: center; gap: 10px;
      padding: 8px 12px; border-radius: 8px;
      background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.04));
      border: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
      font-size: 12px; animation: fadeIn 0.2s ease;
    }
    .tool-icon { font-size: 16px; opacity: 0.7; flex-shrink: 0; }
    .tool-info { flex: 1; min-width: 0; }
    .tool-name { font-weight: 600; text-transform: capitalize; }
    .tool-detail { font-size: 11px; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tool-status { font-size: 10px; padding: 2px 8px; border-radius: 10px; font-weight: 600; white-space: nowrap; }
    .tool-running { background: rgba(255,165,0,0.15); color: orange; }
    .tool-success { background: rgba(76,175,80,0.15); color: #4caf50; }
    .tool-error { background: rgba(244,67,54,0.15); color: #f44336; }
  </style>
</head>
<body>
  <div class="header">
    <div class="status-dot" id="statusDot" title="Checking..."></div>
    <div class="header-title">Coding Agent</div>
  </div>
  <div class="quick-actions">
    <button class="quick-action-btn" data-action="explain">Explain</button>
    <button class="quick-action-btn" data-action="fix">Fix</button>
    <button class="quick-action-btn" data-action="refactor">Refactor</button>
    <button class="quick-action-btn" data-action="review">Review</button>
    <button class="quick-action-btn" data-action="test">Test</button>
    <button class="quick-action-btn" data-action="document">Docs</button>
  </div>
  <div class="messages" id="messages">
    <div class="welcome" id="welcome">
      <h3>Coding AI Agent</h3>
      <p>Select code and use the buttons above,<br>or type a message below.</p>
    </div>
  </div>
  <div class="input-area">
    <div class="input-wrapper">
      <textarea id="messageInput" placeholder="Ask about your code..." rows="1"></textarea>
      <button class="send-btn" id="sendBtn" title="Send message">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 2L11 13"></path>
          <path d="M22 2L15 22L11 13L2 9L22 2Z"></path>
        </svg>
      </button>
    </div>
    <div class="input-hint">Enter to send \xB7 Shift+Enter for new line</div>
  </div>
  <script src="${e.asWebviewUri(b.Uri.joinPath(this.extensionUri,"media","chat.js"))}"></script>
</body>
</html>`}};var l=w(require("vscode")),k=class{static{this.providedCodeActionKinds=[l.CodeActionKind.QuickFix,l.CodeActionKind.Refactor]}provideCodeActions(e,t,s,o){if(t.isEmpty)return[];let i=[],d=new l.CodeAction("Coding Agent: Explain Code",l.CodeActionKind.Empty);d.command={command:"codingAgent.explain",title:"Explain Code"},i.push(d);let p=new l.CodeAction("Coding Agent: Fix Code",l.CodeActionKind.QuickFix);p.command={command:"codingAgent.fix",title:"Fix Code"},i.push(p);let r=new l.CodeAction("Coding Agent: Refactor Code",l.CodeActionKind.Refactor);r.command={command:"codingAgent.refactor",title:"Refactor Code"},i.push(r);let g=new l.CodeAction("Coding Agent: Review Code",l.CodeActionKind.Empty);g.command={command:"codingAgent.review",title:"Review Code"},i.push(g);let m=new l.CodeAction("Coding Agent: Generate Tests",l.CodeActionKind.Empty);return m.command={command:"codingAgent.test",title:"Generate Tests"},i.push(m),i}};var F=w(require("vscode")),H=w(require("http")),q=w(require("https")),B=require("url"),R=class{getConfig(){let e=F.workspace.getConfiguration("codingAgent");return{apiUrl:e.get("apiUrl","http://localhost:3000"),model:e.get("model",""),temperature:e.get("temperature",.7),maxTokens:e.get("maxTokens",4096),stream:e.get("streamResponses",!0)}}async healthCheck(){try{let e=this.getConfig(),t=await this.httpRequest(`${e.apiUrl}/api/health`,"GET",void 0,3e3);return JSON.parse(t).status==="ok"}catch{return!1}}async execute(e){let t=this.getConfig(),s=this.buildRequestBody(e,t),o=await this.httpRequest(`${t.apiUrl}/api/agent/execute`,"POST",s,12e4);return JSON.parse(o)}async stream(e,t,s){let o=this.getConfig(),i=this.buildRequestBody(e,o);return new Promise((d,p)=>{let r=new B.URL(`${o.apiUrl}/api/agent/stream`),g=r.protocol==="https:",m=g?q:H,u=JSON.stringify(i),a="",v=m.request({hostname:r.hostname,port:r.port||(g?443:80),path:r.pathname,method:"POST",headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(u),Accept:"text/event-stream"}},f=>{if(f.statusCode!==200){let C="";f.on("data",A=>C+=A.toString()),f.on("end",()=>p(new Error(`Server error ${f.statusCode}: ${C}`)));return}let T="";f.on("data",C=>{if(s?.aborted){v.destroy(),d(a);return}T+=C.toString();let A=T.split(`
`);T=A.pop()||"";for(let P of A)if(P.startsWith("data: ")){let E=P.slice(6).trim();if(E==="[DONE]")continue;try{let c=JSON.parse(E);c.type==="text"&&c.content?(a+=c.content,t({type:"text",content:c.content})):c.type==="tool_start"?t({type:"tool_start",tool:c.tool,args:c.args}):c.type==="tool_end"?t({type:"tool_end",tool:c.tool,success:c.success,message:c.message}):c.type==="error"||c.error?p(new Error(c.content||c.error)):c.content&&!c.type&&(a+=c.content,t({type:"text",content:c.content}))}catch{}}}),f.on("end",()=>d(a)),f.on("error",p)});v.on("error",p),v.on("timeout",()=>{v.destroy(),p(new Error("Request timed out"))}),v.write(u),v.end()})}buildRequestBody(e,t){return{action:e.action,message:e.message,code:e.code,language:e.language,filePath:e.filePath,workspacePath:e.workspacePath,conversationHistory:e.conversationHistory,model:e.model||t.model||void 0,temperature:e.temperature??t.temperature,maxTokens:e.maxTokens??t.maxTokens}}httpRequest(e,t,s,o=1e4){return new Promise((i,d)=>{let p=new B.URL(e),r=p.protocol==="https:",g=r?q:H,m=s?JSON.stringify(s):void 0,u=g.request({hostname:p.hostname,port:p.port||(r?443:80),path:p.pathname+p.search,method:t,headers:{"Content-Type":"application/json",...m&&{"Content-Length":Buffer.byteLength(m)}}},a=>{let v="";a.on("data",f=>v+=f),a.on("end",()=>{a.statusCode&&a.statusCode>=400?d(new Error(`HTTP ${a.statusCode}: ${v}`)):i(v)}),a.on("error",d)});u.setTimeout(o,()=>{u.destroy(),d(new Error(`Request timed out after ${o}ms`))}),u.on("error",d),m&&u.write(m),u.end()})}};var x=w(require("vscode"));function I(n,e){let t=["explain","fix","refactor","review","test","document"];for(let s of t){let o=x.commands.registerCommand(`codingAgent.${s}`,async()=>{let{code:i,language:d,filePath:p}=M();if(!i){x.window.showWarningMessage("Please select some code in the editor first.");return}await e.sendCodeAction(s,i,d,p)});n.subscriptions.push(o)}n.subscriptions.push(x.commands.registerCommand("codingAgent.generate",async()=>{if(!await x.window.showInputBox({prompt:"Describe the code you want to generate",placeHolder:"e.g., A function that validates email addresses"}))return;let{language:o}=M();await e.sendCodeAction("generate","",o)})),n.subscriptions.push(x.commands.registerCommand("codingAgent.newChat",()=>{e.clearConversation()}))}function M(){let n=x.window.activeTextEditor;if(!n)return{code:"",language:""};let e=n.selection;return{code:e.isEmpty?"":n.document.getText(e),language:n.document.languageId,filePath:n.document.fileName}}function K(n){let e=h.window.createOutputChannel("Coding Agent");e.appendLine("Coding AI Agent extension activated");let t=new R,s=new y(n.extensionUri,t);n.subscriptions.push(h.window.registerWebviewViewProvider(y.viewType,s,{webviewOptions:{retainContextWhenHidden:!0}})),I(n,s),n.subscriptions.push(h.languages.registerCodeActionsProvider({scheme:"file"},new k,{providedCodeActionKinds:k.providedCodeActionKinds}));let o=h.window.createStatusBarItem(h.StatusBarAlignment.Right,100);o.text="$(hubot) Agent",o.tooltip="Coding AI Agent",o.command="codingAgent.newChat",o.show(),n.subscriptions.push(o),U(t,o,s,e);let i=setInterval(()=>U(t,o,s,e),3e4);n.subscriptions.push({dispose:()=>clearInterval(i)}),e.appendLine("All providers and commands registered")}async function U(n,e,t,s){try{let o=await n.healthCheck();o?(e.text="$(hubot) Agent",e.backgroundColor=void 0,e.tooltip="Coding AI Agent \u2014 Connected"):(e.text="$(hubot) Agent $(warning)",e.backgroundColor=new h.ThemeColor("statusBarItem.warningBackground"),e.tooltip="Coding AI Agent \u2014 Backend not reachable. Start the server."),t.updateHealthStatus(o)}catch(o){s.appendLine(`Health check failed: ${o.message}`),e.text="$(hubot) Agent $(warning)",e.backgroundColor=new h.ThemeColor("statusBarItem.warningBackground"),t.updateHealthStatus(!1)}}function N(){}0&&(module.exports={activate,deactivate});
