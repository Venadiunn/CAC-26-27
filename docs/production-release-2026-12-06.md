# Public interface and progress update

The owner requested committing the pending project work, pushing it to GitHub and publishing a production update. This release publishes the verified public interface and a dated `/progress` page, linked from Home. The progress page distinguishes available guest tools from staging data work and the limited AI pilot. It reports benchmark progress without claiming the release gates are complete.

The production public Worker continues using its existing `DB` binding and published news. It does not switch production to staging's approved-content database, publish benchmark fixtures, open reviewer routes, enable anonymous AI or expand pilot access. Private PDF captures, local text inputs, environment files, upload credentials, build caches and model tokens remain excluded by Git ignore rules. The broader development goal remains paused; this is the separately requested publication task.

Release validation: all 88 API tests passed, both app and Cloudflare TypeScript checks passed, lint completed with zero errors and eight warnings, and the production Expo export and public Worker bundle succeeded. One missing `Buffer` import in a test was corrected during release verification. The output web entry is `entry-44493ea996ae71efccca95e221d31a30.js`.

The production deployment before this release used Worker version `adad29a1-4a40-4996-9691-8caf3d00f8a7`, available as a rollback reference. Before deployment, the public feed returned five articles. Hosted browser checks and the final deployment result are reported separately after publication; this file does not preclaim them.
