const axios=require('axios');const env=require('../../config/env');const github=axios.create({baseURL:'https://api.github.com',timeout:20000,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(env.GITHUB_TOKEN?{Authorization:`Bearer ${env.GITHUB_TOKEN}`}:{})}});
function githubError(error){const status=error.response?.status;const e=new Error(status===404?'Repository not found or it is private.':status===403?'GitHub rate limit or permission denied. Add a GITHUB_TOKEN with repository read access.':error.message);e.status=status===404?404:status===403?403:502;return e}
async function getRepo(owner,repo){try{return (await github.get(`/repos/${owner}/${repo}`)).data}catch(e){throw githubError(e)}}
async function getTree(owner,repo,branch){
  try {
    const initial = (await github.get(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)).data;
    if (!initial.truncated) return initial;
    // GitHub truncates very large recursive trees. Walk directory tree SHAs
    // individually so a partial recursive response is never mistaken for a full inventory.
    const root = (await github.get(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}`)).data;
    const complete = [];
    const queue = (root.tree || []).map(entry => ({ ...entry, path: entry.path }));
    let incomplete = Boolean(root.truncated);
    let queueIndex = 0;
    while (queueIndex < queue.length) {
      const entry = queue[queueIndex++];
      if (entry.type === 'tree') {
        const subtree = (await github.get(`/repos/${owner}/${repo}/git/trees/${entry.sha}`)).data;
        for (const child of subtree.tree || []) queue.push({ ...child, path: `${entry.path}/${child.path}` });
        if (subtree.truncated) incomplete = true;
      } else complete.push(entry);
    }
    return { ...initial, tree: complete, truncated: incomplete };
  } catch(e) { throw githubError(e); }
}
async function getFile(owner,repo,filePath){try{const encodedPath=filePath.split('/').map(encodeURIComponent).join('/');return (await github.get(`/repos/${owner}/${repo}/contents/${encodedPath}`)).data}catch(e){throw githubError(e)}}
module.exports={github,getRepo,getTree,getFile};
