import React from 'react';
import {createRoot} from 'react-dom/client';
import {RouterProvider,useParams,useNavigate,useLocation,useBlocker,Link} from 'react-router-dom';
import {createPublicBrowserRouter} from '@/app/navigation/publicBrowserRouter';
const second='117be1da-2308-4bba-9e2a-715c731344ba';
function Page(){const params=useParams();const nav=useNavigate();const loc=useLocation();const blocker=useBlocker(({historyAction})=>historyAction==='POP');
React.useEffect(()=>{fetch('http://localhost:5000/api/records/'+params.id).then(r=>r.text()).then(text=>document.querySelector('#server')!.textContent=text)},[params.id]);
return <main><div id="id">{params.id}</div><div id="internal">{loc.pathname}{loc.search}</div><div id="state">{JSON.stringify(loc.state)}</div><div id="server"/>
<input aria-label="Draft" defaultValue="kept"/><button onClick={()=>nav('/documents/'+second+'?tab=Review&page=3',{state:{from:'/documents/all?page=4'}})}>Next</button>
<button onClick={()=>nav(-1)}>Back</button><div id="blocker">{blocker.state}</div><button onClick={()=>blocker.state==='blocked'&&blocker.reset()}>Stay</button><button onClick={()=>blocker.state==='blocked'&&blocker.proceed()}>Leave</button>
<Link to={'/documents/'+second} target="_blank">Open tab</Link></main>}
createPublicBrowserRouter([{path:'/documents/:id',element:<Page/>},{path:'/documents/revisions/:id/onlyoffice-editor',element:<Page/>}]).then(router=>createRoot(document.querySelector('#root')!).render(<RouterProvider router={router}/>));
