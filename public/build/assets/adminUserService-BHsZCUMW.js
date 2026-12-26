import{c,h as s,q as u}from"./app-Kgerq61I.js";/**
 * @license lucide-react v1.70.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const n={name:"user-x",size:24,node:[["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}],["line",{x1:"17",x2:"22",y1:"8",y2:"13",key:"3nzzx3"}],["line",{x1:"22",x2:"17",y1:"8",y2:"13",key:"1swrse"}]]};n.node;const y=c(n);function o(e){return e.replace(/\s+/g," ").trim()}async function p({search:e="",role:a="all",status:t="all",page:r=1,pageSize:i=20}={}){return s.get(`/api/admin/users${u({search:o(e),role:a==="all"?"":a,status:t==="all"?"":t,page:r,pageSize:i})}`)}async function d(){return s.get("/api/admin/users/stats")}async function m(e){return s.getOrNull(`/api/admin/users/${e}`)}async function f(e){return s.get(`/api/admin/users/${e}/activity`)}function g(e,a){return s.patch(`/api/admin/users/${e}/status`,{status:a})}function x(e){return s.patch(`/api/admin/users/${e}/role`,{role:"user"})}export{y as U,f as a,d as b,x as d,m as g,p as l,g as s};
