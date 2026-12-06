// Problem set. Statements and tests are written for this project; the ideas are classic exercises.
// A problem's first `examples` tests are shown to the player; the rest stay hidden until they fail.
// Each test is { args: [...], expected }. Answers are compared as JSON, so return plain lists, numbers and strings.

function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// reference solutions, used to compute expected answers for generated tests
const REF = {
  islands(grid) {
    const g = grid.map(r => r.slice()), H = g.length, W = H ? g[0].length : 0; let n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (g[y][x] !== 1) continue; n++;
      const stack = [[y, x]]; g[y][x] = 0;
      while (stack.length) {
        const [cy, cx] = stack.pop();
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = cy + dy, nx = cx + dx;
          if (ny >= 0 && ny < H && nx >= 0 && nx < W && g[ny][nx] === 1) { g[ny][nx] = 0; stack.push([ny, nx]); }
        }
      }
    }
    return n;
  },
  stairs(n) { let a = 1, b = 1; for (let i = 2; i <= n; i++) [a, b] = [b, a + b]; return b; },
};
function randomGrid(seed, h, w, density) { const r = seeded(seed); return Array.from({ length: h }, () => Array.from({ length: w }, () => r() < density ? 1 : 0)); }
function pairSumBig() {
  // every number but two is a multiple of 1000, so the only pair that hits an odd target is the planted one
  const n = 2000, nums = Array.from({ length: n }, (_, k) => (k + 1) * 1000);
  nums[37] = 123456; nums[1500] = 7;
  return { args: [nums, 123463], expected: [37, 1500] };
}

const PROBLEMS = [
  {
    id: 'pair-sum', title: 'Pair Sum', diff: 'Easy', topic: 'hash',
    params: ['nums', 'target'], fn: { js: 'pairSum', py: 'pair_sum' },
    statement: `<p>You're given a list of integers <code>nums</code> and an integer <code>target</code>.
      Exactly two different positions in the list hold numbers that add up to <code>target</code>.</p>
      <p>Return those two positions (0-based) as a list <code>[i, j]</code> with <code>i &lt; j</code>.</p>`,
    constraints: ['2 ≤ length of nums ≤ 2,000', '−10⁹ ≤ nums[k], target ≤ 10⁹', 'There is exactly one answer'],
    hint: 'For each number, the partner you need is target − number. A hash map can tell you if you have already seen it.',
    starter: {
      js: 'function pairSum(nums, target) {\n  // return [i, j]\n\n}\n',
      py: 'def pair_sum(nums, target):\n    # return [i, j]\n    pass\n',
    },
    examples: 2,
    tests: [
      { args: [[4, 9, 1, 6], 7], expected: [2, 3] },
      { args: [[3, 3], 6], expected: [0, 1] },
      { args: [[-5, 12, 8, 20], 15], expected: [0, 3] },
      { args: [[0, 7, -7, 2], 0], expected: [1, 2] },
      { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 19], expected: [8, 9] },
      { args: [[1000000000, -1000000000, 5], 0], expected: [0, 1] },
      { args: [[2, 5, 5, 11], 10], expected: [1, 2] },
      pairSumBig(),
    ],
  },
  {
    id: 'tower-stairs', title: 'Tower Stairs', diff: 'Easy', topic: 'dp',
    params: ['n'], fn: { js: 'towerStairs', py: 'tower_stairs' },
    statement: `<p>A tower staircase has <code>n</code> steps. With each move you climb either <b>1</b> or <b>2</b> steps.</p>
      <p>Return how many different sequences of moves take you from the bottom to exactly the top step.</p>`,
    constraints: ['1 ≤ n ≤ 45'],
    hint: 'The ways to reach step n are the ways to reach step n−1 plus the ways to reach step n−2. Build up from the bottom instead of recursing from the top.',
    starter: {
      js: 'function towerStairs(n) {\n\n}\n',
      py: 'def tower_stairs(n):\n    pass\n',
    },
    examples: 2,
    tests: [
      { args: [2], expected: 2 },
      { args: [4], expected: 5 },
      { args: [1], expected: 1 },
      { args: [3], expected: 3 },
      { args: [10], expected: 89 },
      { args: [25], expected: REF.stairs(25) },
      { args: [45], expected: REF.stairs(45) },
    ],
  },
  {
    id: 'count-islands', title: 'Count the Islands', diff: 'Medium', topic: 'graphs',
    params: ['grid'], fn: { js: 'countIslands', py: 'count_islands' },
    statement: `<p>A map is given as a grid of <code>1</code>s (land) and <code>0</code>s (water).</p>
      <p>Land cells that touch up, down, left or right belong to the same island; touching only at a corner doesn't count.
      Return the number of islands.</p>`,
    constraints: ['1 ≤ rows, columns ≤ 60', 'Each cell is 0 or 1'],
    hint: 'Scan every cell. When you find land you haven\'t visited, count an island and flood-fill (DFS or BFS) everything connected to it.',
    starter: {
      js: 'function countIslands(grid) {\n\n}\n',
      py: 'def count_islands(grid):\n    pass\n',
    },
    examples: 2,
    tests: [
      { args: [[[1, 1, 0, 0], [1, 0, 0, 1], [0, 0, 1, 1], [0, 0, 0, 0]]], expected: 2 },
      { args: [[[1, 0, 1], [0, 1, 0], [1, 0, 1]]], expected: 5 },
      { args: [[[0]]], expected: 0 },
      { args: [[[1]]], expected: 1 },
      { args: [[[1, 1, 1, 1, 1]]], expected: 1 },
      { args: [[[1], [0], [1], [1], [0], [1]]], expected: 3 },
      ...[[11, 12, 12, .45], [12, 30, 40, .5], [13, 60, 60, .42]].map(([seed, h, w, d]) => { const grid = randomGrid(seed, h, w, d); return { args: [grid], expected: REF.islands(grid) }; }),
    ],
  },
];
const XP_REWARD = { Easy: 100, Medium: 250, Hard: 600 };   // keep in step with SOLVE_XP in game.js
