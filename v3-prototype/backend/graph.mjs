import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

export async function runGraph(steps, run) {
  const state = Annotation.Root({ run: Annotation(), route: Annotation() });
  const graph = new StateGraph(state)
    .addNode('prepare', async ({ run }) => { await steps.initialize(run); return { run }; })
    .addNode('select', ({ run }) => ({ run, route: steps.select(run) }))
    .addNode('judge', async ({ run }) => ({ run, route: await steps.judge(run) }))
    .addNode('lookup', async ({ run }) => ({ run, route: await steps.lookup(run) }))
    .addNode('finish', ({ run }) => { steps.finish(run); return { run }; })
    .addEdge(START, 'prepare')
    .addEdge('prepare', 'select')
    .addConditionalEdges('select', ({ route }) => route, ['judge', 'finish'])
    .addConditionalEdges('judge', ({ route }) => route, ['lookup', 'select'])
    .addConditionalEdges('lookup', ({ route }) => route, ['judge', 'select'])
    .addEdge('finish', END)
    .compile();
  await graph.invoke({ run }, { recursionLimit: 10_000 });
}
