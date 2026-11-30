# Firebase dependency assessment

The shipped application imports three pinned browser ES modules under `vendor/firebase/12.18.0`, not the full Firebase npm package or its Node Firestore transport.

The npm audit identified `GHSA-m9gg-hp2v-232j` and `GHSA-f596-whhp-79r4` in `@grpc/grpc-js`, with transitive findings in Firebase packages. These advisories concern server-side client-certificate authorization and server-side error handling. See [advisory 1](https://github.com/advisories/GHSA-m9gg-hp2v-232j) and [advisory 2](https://github.com/advisories/GHSA-f596-whhp-79r4).

The browser Firestore bundle uses WebChannel and contains no import of the identified Node package. CI checks that fact together with the pinned SDK checksums. It retains the full npm audit report and fails on any unreviewed high/critical advisory. It recognizes only these two exact advisory IDs and their known dependency chain as outside the shipped runtime. The underlying npm vulnerabilities remain upstream; this is a scope assessment, not a claim that they were patched. Reassess whenever the SDK changes or a server-side runtime is introduced.

Do not run a forced npm downgrade or modify deployed Firebase security rules as part of this assessment.
