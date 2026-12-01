import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const project=path.resolve(root,'../../../../../..');
const app=path.join(project,'eqms');
export default {root,esbuild:{jsx:'automatic'},resolve:{alias:{'@':path.join(app,'src'),react:path.join(app,'node_modules/react'),'react-dom':path.join(app,'node_modules/react-dom'),'react-router-dom':path.join(app,'node_modules/react-router-dom')},dedupe:['react','react-dom','react-router','react-router-dom']},server:{fs:{allow:[app,root]}}};
