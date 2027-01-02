#!/bin/bash
# Moves the live domain between AWS and web02. Usage: bash infra/switch-domain.sh aws|web02
set -euo pipefail
D=opencitycommons.org; STACK=city-commons-site; WEB02=52.204.135.46; TO="${1:-}"
[ "$TO" = aws ] || [ "$TO" = web02 ] || { echo "Usage: bash infra/switch-domain.sh aws|web02"; exit 1; }
A=(aws --profile default --region us-east-1 --no-cli-pager)
ZONE=$("${A[@]}" route53 list-hosted-zones-by-name --dns-name "$D." --query "HostedZones[?Name=='$D.' && Config.PrivateZone==\`false\`].Id" --output text | sed 's#/hostedzone/##')
[[ "$ZONE" =~ ^Z[A-Z0-9]+$ ]] || { echo "Can't find exactly one DNS zone for $D. Nothing was changed."; exit 1; }
CF=$("${A[@]}" cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='DistributionDomain'].OutputValue" --output text)
record() { echo "{\"Action\":\"$1\",\"ResourceRecordSet\":{\"Name\":\"$2\",\"Type\":\"$3\",\"AliasTarget\":{\"HostedZoneId\":\"Z2FDTNDATAQYW2\",\"DNSName\":\"$CF\",\"EvaluateTargetHealth\":false}}}"; }
C=()
for N in "$D" "www.$D"; do
  if [ "$TO" = aws ]; then
    C+=("$(record UPSERT "$N" A)" "$(record UPSERT "$N" AAAA)")
  else
    C+=("{\"Action\":\"UPSERT\",\"ResourceRecordSet\":{\"Name\":\"$N\",\"Type\":\"A\",\"TTL\":300,\"ResourceRecords\":[{\"Value\":\"$WEB02\"}]}}")
    [ "$("${A[@]}" route53 list-resource-record-sets --hosted-zone-id "$ZONE" --query "length(ResourceRecordSets[?Name=='$N.' && Type=='AAAA'])" --output text)" = 0 ] || C+=("$(record DELETE "$N" AAAA)")
  fi
done
if [ "$TO" = aws ]; then
  for p in / /explore/ /status.json; do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "https://$CF$p")" = 200 ] || { echo "https://$CF$p isn't working yet, so the domain stays where it is."; exit 1; }
  done
  echo "The AWS copy is working: https://$CF"
fi
read -r -p "Point $D and www.$D at $TO? Type yes: " OK; [ "$OK" = yes ] || { echo "Nothing was changed."; exit 1; }
"${A[@]}" route53 change-resource-record-sets --hosted-zone-id "$ZONE" --change-batch "{\"Changes\":[$(IFS=,; echo "${C[*]}")]}" --query ChangeInfo.Status --output text
echo "Done. Visitors move over within about 5 minutes. To undo it, run this again with $([ "$TO" = aws ] && echo web02 || echo aws)."
