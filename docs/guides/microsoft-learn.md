# Microsoft Learn in Orchestra

The project MCP editor includes a Microsoft Learn preset for official Microsoft documentation and code samples.

1. Open the project's **MCP** page and choose **Add MCP server**.
2. Choose **Microsoft Learn**. Orchestra fills the name `microsoft-learn` and the URL `https://learn.microsoft.com/api/mcp`.
3. Review the fields and choose **Save**. Selecting the preset alone writes nothing; **Cancel** discards the draft.
4. After the server connects, open **Tools** to see the tools it currently advertises.

The preset uses Orchestra's existing remote MCP client and project configuration. Saving follows the existing confirmation when running sessions would be stopped by an MCP restart. A server already named `microsoft-learn` is configured through its existing card; the preset does not replace it. No global Claude plugin or local server dependency is needed.

Microsoft Learn currently requires no API key. Its service searches documentation, fetches complete pages and finds code samples. Microsoft documents the endpoint and terms in the [Microsoft Learn MCP overview](https://learn.microsoft.com/en-us/training/support/mcp). Queries are sent to that external documentation service when its tools are called.

Tool permissions and each seat's catalog still apply. Maestro can use the connected server when its tools are advertised. A specialist whose catalog excludes it can request a narrow cited reference through Maestro or keep its existing approved research path; the preset does not widen that catalog.

For .NET, C#, Azure and Microsoft SDK work, include the target framework, SDK and package versions from the repository. Ask for the matching official API reference, retain its URL and distinguish documentation from behavior actually observed in a build or test. If a tool is missing, check the server's connection status and advertised tools before changing configuration.
