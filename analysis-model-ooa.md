# Use Case Analysis Model (OOA) — Analyze Channel and Generate Next Week's Plan

Derived from [design-ai-mcn-hackathon.md](design-ai-mcn-hackathon.md), Basic Flow (steps 1–6).

## 1. Use Case & Actors

**Use case:** Analyze Channel and Generate Next Week's Plan
**Primary actor (human):** Creator — initiates both interactions (Analyze, Generate next week)
**Supporting actors (external systems, non-human):** YouTube Data API, Claude API

## 2. Analysis Classes

### Boundary classes
| Class | Mediates between | Responsibility |
|---|---|---|
| `AnalysisPage` | Creator ↔ system | Paste box, loading state, insight cards, next-week table |
| `YouTubeGateway` | system ↔ YouTube Data API | Resolve channel, fetch recent videos |
| `ClaudeGateway` | system ↔ Claude API | Request comparative autopsy, request next-week plan |

> Three boundaries because there are three actors: each non-human supporting actor needs its own boundary, and the Creator needs the UI boundary.

### Control class
| Class | Responsibility |
|---|---|
| `AnalysisController` | Orchestrates the whole use case — drives fetch → autopsy → generation, sits between every boundary and the entities |

> One control class for the use case. It is placed between the Creator's boundary (`AnalysisPage`) and the entities, as required.

### Entity classes
| Class | Responsibility |
|---|---|
| `Channel` | A creator's channel; owns its videos, exposes the set chosen for analysis |
| `Video` | One video's public data; can summarize itself for analysis |
| `Autopsy` | The comparative-analysis result; owns its patterns |
| `Pattern` | One quantified, comparative claim + metric + evidence video ids |
| `ContentPlan` | Next-week plan; owns its day items |
| `ContentPlanItem` | One day's hook, script outline, thumbnail concept, post time, source pattern |

## 3. Sequence Diagram (basic flow, all 6 steps)

```mermaid
sequenceDiagram
    actor Creator
    participant Page as «boundary»<br/>AnalysisPage
    participant Ctrl as «control»<br/>AnalysisController
    participant YT as «boundary»<br/>YouTubeGateway
    participant CL as «boundary»<br/>ClaudeGateway
    participant Ch as «entity»<br/>Channel
    participant Vid as «entity»<br/>Video
    participant Aut as «entity»<br/>Autopsy
    participant Pat as «entity»<br/>Pattern
    participant Plan as «entity»<br/>ContentPlan
    participant Item as «entity»<br/>ContentPlanItem
    actor YTApi as YouTube Data API
    actor Claude as Claude API

    Note over Creator,Claude: Steps 1–4: paste channel → comparative autopsy
    Creator->>Page: analyzeChannel(channelUrl)
    Page->>Ctrl: analyze(channelUrl)

    Ctrl->>YT: resolveChannel(channelUrl)
    YT->>YTApi: request channel
    YTApi-->>YT: channelData
    YT-->>Ctrl: channelData
    Ctrl->>Ch: «create» create(channelData)

    Ctrl->>YT: fetchRecentVideos(channelId, count=20)
    YT->>YTApi: request recent videos
    YTApi-->>YT: videoDataList
    YT-->>Ctrl: videoDataList
    loop for each videoData
        Ctrl->>Vid: «create» create(videoData)
        Ctrl->>Ch: addVideo(video)
    end

    Ctrl->>Ch: getAnalysisSet()
    Ch-->>Ctrl: videos
    loop for each video
        Ctrl->>Vid: toAnalysisSummary()
        Vid-->>Ctrl: summary
    end

    Ctrl->>CL: requestComparativeAutopsy(videoSummaries)
    CL->>Claude: completion (winners vs flops)
    Claude-->>CL: autopsyData
    CL-->>Ctrl: autopsyData
    Ctrl->>Aut: «create» create()
    loop for each patternData
        Ctrl->>Pat: «create» create(claim, metric, evidenceVideoIds)
        Ctrl->>Aut: addPattern(pattern)
    end
    Ctrl-->>Page: autopsy
    Note over Page: renders insight cards

    Note over Creator,Claude: Steps 5–6: review → generate next week
    Creator->>Page: generateNextWeek()
    Page->>Ctrl: generateNextWeek()

    Ctrl->>CL: requestNextWeekPlan(autopsy)
    CL->>Claude: completion (engineer next week)
    Claude-->>CL: planData
    CL-->>Ctrl: planData
    Ctrl->>Plan: «create» create()
    loop for each rowData
        Ctrl->>Item: «create» create(day, hook, scriptOutline, thumbnailConcept, postTime, basedOnPattern)
        Ctrl->>Plan: addItem(item)
    end
    Ctrl-->>Page: contentPlan
    Note over Page: renders next-week table
```

**Rule compliance checkpoints:**
- Creator (human) talks only to `AnalysisPage`; the page never sends a message *to* the human (renders are notes, not arrows).
- `AnalysisController` sits between the initiating actor's boundary and all entities.
- External actors (YouTube/Claude) are reached only through their boundary gateways.
- `getAnalysisSet()` asks **one** `Channel` for *its* videos — it does not retrieve all videos of the `Video` class globally.
- `toAnalysisSummary()` asks each `Video` to do the work, instead of pulling its raw fields out.
- No DB / persistence / implementation constructs appear.

## 4. VOPC Class Diagram (derived from the sequence)

```mermaid
classDiagram
    class AnalysisPage {
        <<boundary>>
        +analyzeChannel(channelUrl)
        +generateNextWeek()
    }
    class AnalysisController {
        <<control>>
        +analyze(channelUrl)
        +generateNextWeek()
    }
    class YouTubeGateway {
        <<boundary>>
        +resolveChannel(channelUrl)
        +fetchRecentVideos(channelId, count)
    }
    class ClaudeGateway {
        <<boundary>>
        +requestComparativeAutopsy(videoSummaries)
        +requestNextWeekPlan(autopsy)
    }
    class Channel {
        <<entity>>
        +create(channelData)
        +addVideo(video)
        +getAnalysisSet()
    }
    class Video {
        <<entity>>
        +create(videoData)
        +toAnalysisSummary()
    }
    class Autopsy {
        <<entity>>
        +create()
        +addPattern(pattern)
    }
    class Pattern {
        <<entity>>
        +create(claim, metric, evidenceVideoIds)
    }
    class ContentPlan {
        <<entity>>
        +create()
        +addItem(item)
    }
    class ContentPlanItem {
        <<entity>>
        +create(day, hook, scriptOutline, thumbnailConcept, postTime, basedOnPattern)
    }

    AnalysisPage ..> AnalysisController
    AnalysisController ..> YouTubeGateway
    AnalysisController ..> ClaudeGateway
    AnalysisController ..> Channel
    AnalysisController ..> Autopsy
    AnalysisController ..> ContentPlan
    Channel "1" o-- "*" Video
    Autopsy "1" o-- "*" Pattern
    ContentPlan "1" o-- "*" ContentPlanItem
    Pattern "*" ..> "*" Video : evidence
    ContentPlanItem "*" --> "1" Pattern : basedOn
```

- **Dependencies** (`..>`): the boundary→control and control→boundary/entity message paths.
- **Aggregations** (`o--`): `Channel`◇–`Video`, `Autopsy`◇–`Pattern`, `ContentPlan`◇–`ContentPlanItem`.
- **Associations**: `Pattern`–`Video` (evidence) and `ContentPlanItem`→`Pattern` (`basedOn`), giving the traceability the invariants require.
- Each operation lives in the class of the **receiver** of the corresponding message. Actors are not classes.

## 5. Flow-step → message traceability

| Basic flow step | Messages |
|---|---|
| 1. Paste URL, click Analyze | `analyzeChannel` → `analyze` |
| 2. Resolve channel, fetch ~20 videos | `resolveChannel`, `create(Channel)`, `fetchRecentVideos`, `create(Video)`, `addVideo` |
| 3. Loading, send batch to Claude for autopsy | `getAnalysisSet`, `toAnalysisSummary`, `requestComparativeAutopsy` |
| 4. Render insight cards | `create(Autopsy)`, `create(Pattern)`, `addPattern`, return `autopsy` |
| 5. Click Generate next week | `generateNextWeek` → `generateNextWeek` |
| 6. Render next-week table | `requestNextWeekPlan`, `create(ContentPlan)`, `create(ContentPlanItem)`, `addItem`, return `contentPlan` |

Every basic-flow step is covered. The alternative flows (A1–A5) are modeled in §6 below, with the analysis-class additions they introduce summarized in §7.

## 6. Alternative Flows

These extend the basic flow at the indicated step. They introduce one new entity, `CachedChannelLibrary` (the curated set of pre-cached example channels, each carrying a pre-baked `Autopsy`), and additional operations on existing classes (consolidated in §7). The library is an in-model entity, not a database — the pre-baked fixtures are treated as objects the system already holds.

### A1 — Live fetch slow / quota (extends step 2)

If the live fetch exceeds ~4s or returns a quota/rate error, the system silently falls back to the matching pre-cached channel and resumes at step 3.

```mermaid
sequenceDiagram
    participant Ctrl as «control»<br/>AnalysisController
    participant YT as «boundary»<br/>YouTubeGateway
    participant Lib as «entity»<br/>CachedChannelLibrary
    participant Ch as «entity»<br/>Channel
    actor YTApi as YouTube Data API

    Ctrl->>YT: fetchRecentVideos(channelId, count=20)
    YT->>YTApi: request recent videos
    YTApi-->>YT: quota/rate error (or no response within ~4s)
    YT-->>Ctrl: fetchFailed(reason)
    Ctrl->>Lib: findMatching(channelUrl)
    Lib-->>Ctrl: cachedChannel
    Note over Ctrl,Ch: cachedChannel already owns its videos
    Note over Ctrl: resume basic flow at step 3 (getAnalysisSet on cachedChannel)
```

### A2 — Invalid / private channel (extends step 2)

If the URL is invalid, private, or has too few videos, the system shows a friendly message and offers the cached example channels as one-click buttons, then returns to step 1.

```mermaid
sequenceDiagram
    actor Creator
    participant Page as «boundary»<br/>AnalysisPage
    participant Ctrl as «control»<br/>AnalysisController
    participant YT as «boundary»<br/>YouTubeGateway
    participant Lib as «entity»<br/>CachedChannelLibrary
    actor YTApi as YouTube Data API

    Ctrl->>YT: resolveChannel(channelUrl)
    YT->>YTApi: request channel
    YTApi-->>YT: not found / private / too few videos
    YT-->>Ctrl: resolveFailed(reason)
    Ctrl->>Lib: listExamples()
    Lib-->>Ctrl: exampleChannels
    Ctrl-->>Page: showError(message, exampleChannels)
    Note over Page: renders friendly message + one-click example buttons
    Note over Creator,Page: return to step 1 — Creator pastes again or picks an example
    Creator->>Page: analyzeChannel(exampleUrl)
```

### A3 — Generic-insight guardrail (extends step 4)

After the autopsy is built, every claim must be BOTH quantified and comparative. If any claim is generic, the system re-prompts Claude once with a stricter instruction; if still generic, only the passing claims are surfaced. The guardrail belongs to `Autopsy`, which evaluates each of its `Pattern`s.

```mermaid
sequenceDiagram
    participant Ctrl as «control»<br/>AnalysisController
    participant CL as «boundary»<br/>ClaudeGateway
    participant Aut as «entity»<br/>Autopsy
    participant Pat as «entity»<br/>Pattern
    participant Page as «boundary»<br/>AnalysisPage
    actor Claude as Claude API

    Note over Ctrl,Pat: Autopsy + Patterns already built (basic flow step 4)
    Ctrl->>Aut: countGenericPatterns()
    loop for each pattern (internal to Autopsy)
        Aut->>Pat: isQuantifiedAndComparative()
        Pat-->>Aut: valid?
    end
    Aut-->>Ctrl: genericCount
    alt genericCount > 0
        Ctrl->>CL: requestComparativeAutopsy(videoSummaries, strictMode=true)
        CL->>Claude: completion (stricter instruction)
        Claude-->>CL: revisedAutopsyData
        CL-->>Ctrl: revisedAutopsyData
        Note over Ctrl,Pat: rebuild patterns from revisedAutopsyData (as in step 4)
        Ctrl->>Aut: dropGenericPatterns()
    end
    Ctrl-->>Page: autopsy
    Note over Page: renders only the cards that pass the bar
```

### A4 — Transcript missing (extends step 3)

If a video's transcript is unavailable, the system degrades to metadata + thumbnail for that video rather than dropping it. The decision belongs to `Video` inside `toAnalysisSummary()`.

```mermaid
sequenceDiagram
    participant Ctrl as «control»<br/>AnalysisController
    participant Vid as «entity»<br/>Video

    loop for each video in analysis set
        Ctrl->>Vid: toAnalysisSummary()
        alt transcript unavailable
            Note over Vid: degrade to metadata + thumbnail (video is NOT dropped)
        end
        Vid-->>Ctrl: summary (full, or degraded)
    end
    Note over Ctrl: resume basic flow at step 3 (requestComparativeAutopsy)
```

### A5 — Claude call fails (extends step 3 or step 6)

If a Claude call errors or times out, the system retries once. For a cached channel, the pre-baked autopsy is the final safety net so the demo runs with zero live dependencies. (Shown for the autopsy call; the generate-next-week call follows the same retry shape.)

```mermaid
sequenceDiagram
    participant Ctrl as «control»<br/>AnalysisController
    participant CL as «boundary»<br/>ClaudeGateway
    participant Ch as «entity»<br/>Channel
    participant Page as «boundary»<br/>AnalysisPage
    actor Claude as Claude API

    Ctrl->>CL: requestComparativeAutopsy(videoSummaries)
    CL->>Claude: completion
    Claude-->>CL: error / timeout
    CL-->>Ctrl: requestFailed
    Ctrl->>CL: requestComparativeAutopsy(videoSummaries)
    CL->>Claude: completion (retry once)
    alt retry succeeds
        Claude-->>CL: autopsyData
        CL-->>Ctrl: autopsyData
        Note over Ctrl: resume basic flow at step 4
    else retry also fails
        Claude-->>CL: error / timeout
        CL-->>Ctrl: requestFailed
        alt channel is cached
            Ctrl->>Ch: getPrebakedAutopsy()
            Ch-->>Ctrl: autopsy
            Ctrl-->>Page: autopsy
            Note over Page: renders pre-baked cards (safety net)
        else live channel, no fallback
            Ctrl-->>Page: showError("analysis temporarily unavailable")
        end
    end
```

## 7. VOPC Additions from Alternative Flows

The alternative flows add one class and several operations. Operations live in the class that **receives** the corresponding message.

| Class | Stereotype | Added operation | From flow |
|---|---|---|---|
| `CachedChannelLibrary` | entity (new) | `findMatching(channelUrl)` | A1 |
| `CachedChannelLibrary` | entity (new) | `listExamples()` | A2 |
| `AnalysisPage` | boundary | `showError(message, exampleChannels)` | A2, A5 |
| `YouTubeGateway` | boundary | returns `fetchFailed`/`resolveFailed` outcomes | A1, A2 |
| `ClaudeGateway` | boundary | `requestComparativeAutopsy(videoSummaries, strictMode)` (overload) | A3 |
| `Autopsy` | entity | `countGenericPatterns()`, `dropGenericPatterns()` | A3 |
| `Pattern` | entity | `isQuantifiedAndComparative()` | A3 |
| `Video` | entity | `hasTranscript()` (used internally by `toAnalysisSummary`) | A4 |
| `Channel` | entity | `getPrebakedAutopsy()` | A5 |

### Updated VOPC (basic + alternative flows)

```mermaid
classDiagram
    class AnalysisPage {
        <<boundary>>
        +analyzeChannel(channelUrl)
        +generateNextWeek()
        +showError(message, exampleChannels)
    }
    class AnalysisController {
        <<control>>
        +analyze(channelUrl)
        +generateNextWeek()
    }
    class YouTubeGateway {
        <<boundary>>
        +resolveChannel(channelUrl)
        +fetchRecentVideos(channelId, count)
    }
    class ClaudeGateway {
        <<boundary>>
        +requestComparativeAutopsy(videoSummaries, strictMode)
        +requestNextWeekPlan(autopsy)
    }
    class CachedChannelLibrary {
        <<entity>>
        +findMatching(channelUrl)
        +listExamples()
    }
    class Channel {
        <<entity>>
        +create(channelData)
        +addVideo(video)
        +getAnalysisSet()
        +getPrebakedAutopsy()
    }
    class Video {
        <<entity>>
        +create(videoData)
        +hasTranscript()
        +toAnalysisSummary()
    }
    class Autopsy {
        <<entity>>
        +create()
        +addPattern(pattern)
        +countGenericPatterns()
        +dropGenericPatterns()
    }
    class Pattern {
        <<entity>>
        +create(claim, metric, evidenceVideoIds)
        +isQuantifiedAndComparative()
    }
    class ContentPlan {
        <<entity>>
        +create()
        +addItem(item)
    }
    class ContentPlanItem {
        <<entity>>
        +create(day, hook, scriptOutline, thumbnailConcept, postTime, basedOnPattern)
    }

    AnalysisPage ..> AnalysisController
    AnalysisController ..> YouTubeGateway
    AnalysisController ..> ClaudeGateway
    AnalysisController ..> CachedChannelLibrary
    AnalysisController ..> Channel
    AnalysisController ..> Autopsy
    AnalysisController ..> ContentPlan
    CachedChannelLibrary "1" o-- "*" Channel : examples
    Channel "0..1" --> "0..1" Autopsy : prebaked
    Channel "1" o-- "*" Video
    Autopsy "1" o-- "*" Pattern
    ContentPlan "1" o-- "*" ContentPlanItem
    Pattern "*" ..> "*" Video : evidence
    ContentPlanItem "*" --> "1" Pattern : basedOn
```

### Alternative-flow → message traceability

| Alt flow | Extends step | Key messages |
|---|---|---|
| A1 live fetch slow/quota | 2 | `fetchFailed`, `findMatching`, resume at step 3 |
| A2 invalid/private channel | 2 | `resolveFailed`, `listExamples`, `showError`, back to step 1 |
| A3 generic-insight guardrail | 4 | `countGenericPatterns`, `isQuantifiedAndComparative`, `requestComparativeAutopsy(strictMode)`, `dropGenericPatterns` |
| A4 transcript missing | 3 | `toAnalysisSummary` degrades via `hasTranscript` (no drop) |
| A5 Claude call fails | 3 / 6 | retry `requestComparativeAutopsy`, then `getPrebakedAutopsy` or `showError` |
