# How the website is published

A change merged to `main` builds the 3D model, puts it together with `website/`, opens it in Chrome to test it, and publishes it to https://opencitycommons.org. Pull requests are built and tested, but they never get access to AWS. Anyone can open one safely.

GitHub signs in to AWS with a short-lived token, so no AWS key is stored here. Only the `main` branch of this repository can use the publishing role, and the role can only change this website.

| File | Purpose |
| --- | --- |
| `.github/workflows/site.yml` | Build, test and publish |
| `infra/site.yml` | Everything in AWS: private storage, CloudFront, certificate, publishing role, traffic alert |
| `infra/setup-aws.sh` | Creates or updates that, run by a maintainer |
| `infra/switch-domain.sh` | Moves the domain to AWS, or back to the old server |

**To undo a bad release,** revert the change on `main`. For a faster fix, open Actions > Site > Run workflow and enter the full ID of an earlier commit. That works for any commit since this workflow was added.
