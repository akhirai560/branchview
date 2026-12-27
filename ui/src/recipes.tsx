// Resolve the real shadcn variants once at build time. Keep dynamic values,
// keyboard handling and form state in Branchview's native DOM.
import { renderToStaticMarkup } from "react-dom/server"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Kbd } from "@/components/ui/kbd"
import { Card, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Alert } from "@/components/ui/alert"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { TableHead, TableCell } from "@/components/ui/table"
import { Progress } from "@/components/ui/progress"

const rules: [string, React.ReactElement, string?, string?][] = [
  [".primary", <Button />],
  [".outline", <Button variant="outline" />],
  [".primary.compact", <Button size="sm" />],
  [".outline.compact", <Button variant="outline" size="sm" />],
  [".iconbtn", <Button variant="ghost" size="icon-sm" />],
  [".small", <Button variant="ghost" size="icon-xs" />],
  [".textlink", <Button variant="link" className="normal-case tracking-normal text-sm border-0 h-auto p-0 text-[var(--link)] no-underline hover:underline" />],
  ["input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=hidden],[type=color])", <Input />],
  ["textarea", <Textarea className="resize-y" />],
  ["label:has(>input:not([type=checkbox],[type=radio])),label:has(>select),label:has(>textarea)", <Label className="block" />],
  ["kbd", <Kbd />],
  [".card,.metrics,.ticket,.node,.archivedCards,.pointGroup", <Card className="p-0 gap-0" />, "flex flex-col p-0 gap-0 overflow-hidden text-sm"],
  [".cardtop h2,dialog h2,h3", <CardTitle />],
  [".heading p,.help,.pad p", <CardDescription />],
  [".state,.connectionstate,.featuretag", <Badge />, "w-fit overflow-hidden text-foreground"],
  [".warning", <Alert variant="destructive" className="block" />],
  ["hr", <Separator />],
  [".skeleton", <Skeleton />],
  ["th", <TableHead />],
  ["td", <TableCell />],
  ["progress", <Progress value={0} />, "", "progress-track"],
]
export default rules.map(([selector,element,omit="",slot])=>{
  const html=renderToStaticMarkup(element)
  const target=slot?html.split("<").find(part=>part.includes('data-slot="'+slot+'"')):html
  const classes=target?.match(/class="([^"]+)"/)?.[1]
  if(!classes)throw new Error("No shadcn classes for "+selector)
  // Group markers are hooks for descendants, not Tailwind utilities.
  const skip=new Set(omit.split(" "))
  const apply=classes.replaceAll("&gt;",">").replaceAll("&lt;","<").replaceAll("&#x27;", "'").replaceAll("&amp;","&").split(/\s+/).filter(c=>!c.startsWith("group/")&&!skip.has(c))
  return selector+" { @apply "+apply.join(" ")+"; }"
}).join("\n")
