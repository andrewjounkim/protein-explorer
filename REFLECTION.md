Reflection: Protein Explorer

My process

I started by writing a spec before any code. SPEC.md lays out the architecture, the exact math for the twist angles, an MVP checklist, and stretch goals. I also wrote a CLAUDE.md with rules for the AI:

work in small steps

run the tests after every step

comment the why in plain language

never commit for me

Before any code existed, I asked Claude to point out what was ambiguous in my spec and propose a build order. Then I fed it the build one step at a time from prompts I had written in advance: the parser, then the geometry tests before the geometry code, then classification, the 3D view, the plot, and the UI. After the MVP worked, I asked for a strict review against the spec, without fixes, so I could decide what mattered. The first UI felt bland, so I pushed for a redesign with the protein as the centrepiece. Near the end I fixed the review's biggest problems, added a welcome page, and rewrote the core dihedral() function myself.

Tools and strategies

I used Claude Opus 5.5 in chat to help shape the spec. For building I used Claude Code in VS Code as an agent, also on Opus 5.5. It could run the tests, build the site, and even check the UI in a headless browser with screenshots. I used GitHub Actions to run the tests on every push and to deploy to GitHub Pages. This was an agentic, spec-first process like HW10, but with a lot more structure up front.

Why I made these choices

The agent could verify its own work by running tests and taking screenshots, which saved me from clicking through everything after every change. But I didn't want a black box, so the spec and rules kept me in control. Asking for tests before the geometry code meant the math was checked against helices built from known angles, not just against itself. In general, I chose to work with proteins from a personal struggle I felt with trying to find a software capable of modeling and studying any protein in real detail. That branched off later to twist angle as it was a familiar as well as a critical concept that I thought would be even more valuable to model leveraging AI.

Where AI got it wrong

The clearest case was the "sheet" region. The AI's first box for β-sheet angles was too wide and caught stretched-out loop shapes. Hemoglobin, which has no sheets at all, showed up as 8% sheet, and the 3D ribbon drew fake sheet arrows. Every test passed, because the tests only checked textbook angles. I only noticed because the numbers didn't match what I knew about hemoglobin. We measured 15 box sizes against the scientists' own labels on five proteins and picked the one that agreed best. Hemoglobin dropped to 3%, with no fake arrows.

A second case: the feature comparing our results with the scientists' labels never appeared in the browser at all. The flag that turned it on was dropped in one function. Its unit tests passed, and it went unnoticed for several steps. That taught me that passing tests don't prove a feature actually shows up for the user.

What changed from my pre-113 approach

For my pre-113 approach, I would have just loaded up Claude browser, pasted in the requirements, and said to think of a project and start building it in the same session. I would then counterprompt to any issues with short, unplanned prompting that would only focus on getting the result and have no guides of the process of getting to it.

Now, I have a specific procedure I go through when working on these projects. I first use Claude browser to brainstorm ideas within the parameter of the project after giving it some directions I plan on going to. Then, I ask it to write a couple skeleton prompts for me that I can paste into Claude Code so that the initial few prompts are very meticulously crafted and have no missing information. I would do the rest of the editing and prompting in Claude Code on VS Code as I feel that it translates prompts and text more accurately into working code.

With more time

Read the newer mmCIF file format, so giant structures like ribosomes work.
Use the real curved allowed regions instead of rectangles.
Show side chains.
Flag amino acids sitting in "impossible" regions as possible errors in the data.
Drag a box on the plot to select a whole region in 3D.
