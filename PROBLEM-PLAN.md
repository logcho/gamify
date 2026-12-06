# Problem plan

Which problems to write next, picked from how often companies ask them.

**Source:** [liquidslr/leetcode-company-wise-problems](https://github.com/liquidslr/leetcode-company-wise-problems), cloned 2026-12-06.
- I used each company's "last six months" list.
- Each problem's score adds up its frequency across all 470 companies. The big-tech companies count 3×: Google, Meta, Amazon, Microsoft, Apple, Bloomberg, Uber, Netflix, LinkedIn, Airbnb, TikTok, Oracle, Adobe, Salesforce, Goldman Sachs, Nvidia, Stripe and DoorDash.
- **#** is the problem's rank in that score.
- **Big tech** is how many of those 18 companies asked it.

**Rules for writing them:**
- We only use the *idea* of each problem, which is a classic exercise anyone can write up.
- Every statement, story, example and test is written fresh for this project, in the style of `mockup/problems.js`.
- Don't copy LeetCode's wording, examples or titles into the game.
- Don't copy the source CSVs into this repo, because they have no licence.

**Needs column:** what the judge has to support before the problem can go in.
- **list:** the judge has to build and read back linked lists.
- **tree:** the judge has to build binary trees from a level-order array.
- **class:** the player writes a class whose methods the judge calls in order.
- Problems with none of these work with today's judge.

## Already in the game

| Ours | Classic idea | # | Skill |
|---|---|---|---|
| Pair Sum | Two Sum | 1 | Hash Maps |
| Count the Islands | Number of Islands | 4 | Graphs |
| Tower Stairs | Climbing Stairs | 55 | Dynamic Prog. |

## First batch: 12 problems, no new judge features

Ranks 2–37. Together with the three above, they cover every skill except Trees and Linked Lists.

| Working title | Classic idea | # | Big tech | Diff | Skill |
|---|---|---|---|---|---|
| Merge the Patrol Shifts | Merge Intervals | 2 | 11 | Medium | Arrays |
| No-Repeat Incantation | Longest Substring Without Repeating Characters | 3 | 10 | Medium | Two Pointers |
| Market Day | Best Time to Buy and Sell Stock | 6 | 8 | Easy | Arrays |
| Scrambled Runes | Group Anagrams | 7 | 8 | Medium | Hash Maps |
| Sealed Brackets | Valid Parentheses | 8 | 6 | Easy | Recursion (stack) |
| Exact Tribute | Subarray Sum Equals K | 13 | 7 | Medium | Hash Maps |
| Widest Moat | Container With Most Water | 14 | 6 | Medium | Two Pointers |
| Best Hunting Streak | Maximum Subarray | 16 | 7 | Medium | Dynamic Prog. |
| Unfold the Scroll | Decode String | 17 | 7 | Medium | Recursion |
| Most Common Loot | Top K Frequent Elements | 20 | 7 | Medium | Hash Maps |
| Spreading Blight | Rotting Oranges | 22 | 7 | Medium | Graphs |
| Raid the Vaults | House Robber | 37 | 6 | Medium | Dynamic Prog. |

## Second batch: needs list and tree support

| Working title | Classic idea | # | Diff | Skill | Needs |
|---|---|---|---|---|---|
| Reverse the Caravan | Reverse Linked List | 34 | Easy | Linked Lists | list |
| Merge Two Columns | Merge Two Sorted Lists | 48 | Easy | Linked Lists | list |
| Endless Corridor | Linked List Cycle | 84 | Easy | Linked Lists | list |
| Shuffle the Line | Reorder List | 86 | Medium | Linked Lists | list |
| Tallest Tree | Maximum Depth of Binary Tree | 94 | Easy | Trees | tree |
| Widest Branch Span | Diameter of Binary Tree | 106 | Easy | Trees | tree |
| True Search Tree | Validate Binary Search Tree | 120 | Medium | Trees | tree |
| Kth Lightest Relic | Kth Smallest Element in a BST | 184 | Medium | Trees | tree |

## Later: Medium and Hard

| Working title | Classic idea | # | Diff | Skill | Needs |
|---|---|---|---|---|---|
| Satchel of Recent Items | LRU Cache | 5 | Medium | Linked Lists | class |
| Rain on the Ramparts | Trapping Rain Water | 10 | Hard | Two Pointers | |
| Watchtower Peaks | Sliding Window Maximum | 11 | Hard | Two Pointers | |
| Merge the Armies | Merge k Sorted Lists | 12 | Hard | Linked Lists | list |
| Three-Gem Balance | 3Sum | 18 | Medium | Two Pointers | |
| Shifted Shelf | Search in Rotated Sorted Array | 21 | Medium | Arrays | |
| Training Order | Course Schedule | 26 | Medium | Graphs | |
| Rune Keypad | Letter Combinations of a Phone Number | 28 | Medium | Recursion | |
| Spiral Dungeon | Spiral Matrix | 30 | Medium | Arrays | |
| Dragon's Supper | Koko Eating Bananas | 31 | Medium | Arrays | |
| Unbroken Chain | Longest Consecutive Sequence | 42 | Medium | Hash Maps | |
| Warmer Days | Daily Temperatures | 61 | Medium | Arrays | |
| Stepping Stones | Jump Game | 66 | Medium | Dynamic Prog. | |
| Cheapest Griffin Route | Cheapest Flights Within K Stops | 67 | Medium | Graphs | |
| Heaviest Path | Binary Tree Maximum Path Sum | 70 | Hard | Trees | tree |
| Every Subset | Subsets | 73 | Medium | Recursion | |
| Everyone Else's Strength | Product of Array Except Self | 76 | Medium | Arrays | |
| Word in the Grid | Word Search | 78 | Medium | Recursion | |
| Balanced Spells | Generate Parentheses | 82 | Medium | Recursion | |
| Eight Queens' Court | N-Queens | 110 | Hard | Recursion | |

**Left out:**
- SQL problems, such as "Second Highest Salary".
- Trick-math problems, such as Palindrome Number and Reverse Integer.
- Very close variants of problems already listed, such as Course Schedule II and Best Time to Buy and Sell Stock II.
