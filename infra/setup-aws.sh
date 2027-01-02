#!/bin/bash
# Creates the AWS side of the website once, with the default AWS profile. Running it again updates it.
# It doesn't move the live domain. infra/switch-domain.sh does that, after testing.
set -euo pipefail
cd "$(dirname "$0")"; D=opencitycommons.org; STACK=city-commons-site; REPO=OrpheusInc/city-commons
A=(aws --profile default --region us-east-1 --no-cli-pager)
ACCOUNT=$("${A[@]}" sts get-caller-identity --query Account --output text)
echo "AWS account: $ACCOUNT, signed in as $("${A[@]}" sts get-caller-identity --query Arn --output text)"
ZONE=$("${A[@]}" route53 list-hosted-zones-by-name --dns-name "$D." --query "HostedZones[?Name=='$D.' && Config.PrivateZone==\`false\`].Id" --output text | sed 's#/hostedzone/##')
[[ "$ZONE" =~ ^Z[A-Z0-9]+$ ]] || { echo "Can't find exactly one DNS zone for $D in this account. Nothing was changed."; exit 1; }
OURS=$("${A[@]}" cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id GitHubProvider --query StackResourceDetail.PhysicalResourceId --output text 2>/dev/null || true)
PROVIDER=$("${A[@]}" iam list-open-id-connect-providers --query "OpenIDConnectProviderList[?ends_with(Arn, 'token.actions.githubusercontent.com')].Arn | [0]" --output text)
if [ "$PROVIDER" = None ] || [ "$PROVIDER" = "$OURS" ]; then PROVIDER=""; fi
"${A[@]}" cloudformation validate-template --template-body file://site.yml >/dev/null
echo; echo "This creates, in that account: private storage, a CloudFront delivery network, a free certificate,"
echo "a publishing role that only the main branch of $REPO can use, and an email alert for heavy traffic."
[ -z "$PROVIDER" ] && echo "It also lets GitHub Actions sign in to this account (only for that role)." || echo "It uses the GitHub sign-in this account already has."
echo "The live site doesn't change yet."
read -r -p "Email for traffic alerts [benjamin@orpheusinc.com]: " EMAIL; EMAIL="${EMAIL:-benjamin@orpheusinc.com}"
read -r -p "Type the account number to continue: " OK; [ "$OK" = "$ACCOUNT" ] || { echo "Nothing was changed."; exit 1; }
echo "Creating it. This usually takes 5 to 15 minutes."
"${A[@]}" cloudformation deploy --stack-name "$STACK" --template-file site.yml --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  --parameter-overrides HostedZoneId="$ZONE" AlertEmail="$EMAIL" ExistingGitHubProvider="$PROVIDER"
out() { "${A[@]}" cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
echo; echo "Done. Test address: https://$(out DistributionDomain) (empty until the first publish)"; echo
V=("AWS_ROLE_ARN=$(out RoleArn)" "SITE_BUCKET=$(out Bucket)" "SITE_DISTRIBUTION=$(out DistributionId)")
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  for v in "${V[@]}"; do gh variable set "${v%%=*}" --repo "$REPO" --body "${v#*=}"; done; echo "GitHub now has the three settings it needs."
else
  echo "Add these in GitHub: https://github.com/$REPO/settings/variables/actions (Variables, not Secrets)"; printf '  %s\n' "${V[@]}"
fi
