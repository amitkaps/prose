/** @prose
 * # Departures
 *
 * Where this repository departs from craftz's rules, as `craftz rules holds` says.
 */
export default {
  codeHealth: {
    complexity: { target: 20, over: { 20: 4, 40: 1 } },
    functionLoc: { target: 50, over: { 50: 17, 100: 1 } },
    depth: { target: 4, over: { 4: 1 } },
    params: { target: 4, over: { 4: 3 } },
    fileLoc: { target: 300, over: { 300: 2 } },
    fileImports: { target: 10, over: { 10: 3 } },
    cycleImports: { target: 0, over: { 0: 0 } },
  },
};
