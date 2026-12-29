"""Integration smoke test with the official Python MCP client and JSON Schema."""
import asyncio
import json
from pathlib import Path

from jsonschema import Draft202012Validator
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def check_playground():
    server = StdioServerParameters(command="node", args=["bin/buddy.js", "mcp", "--playground"])
    async with stdio_client(server) as streams:
        async with ClientSession(*streams) as session:
            await session.initialize()
            assert len((await session.list_tools()).tools) == 8
            async def call(name, **kwargs):
                result = await session.call_tool("buddy_" + name, kwargs)
                assert not result.isError
                return json.loads(result.content[0].text)
            pair = await call("connect")
            assert pair["url"].startswith("https://getbuddyai.app/buddy-lang/#pair=")
            assert (await call("read")) == {"shared": False}
            assert (await call("propose", source='world "Garden"\ntree'))["revision"] == 1
            assert not (await call("propose", source="unknown"))["ok"]
            print("Verified the optional playground tools")


async def main():
    await check_playground()
    server = StdioServerParameters(command="node", args=["bin/buddy.js", "mcp"])
    async with stdio_client(server) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            hello = await session.initialize()
            assert hello.serverInfo.name == "buddy-lang"
            tools = await session.list_tools()
            assert len(tools.tools) == 5

            async def call(name, **kwargs):
                result = await session.call_tool("buddy_" + name, kwargs)
                assert not result.isError, result
                return json.loads(result.content[0].text)

            schemas = {}
            for kind in ("app", "model", "network", "world", "painting"):
                schema = await call("schema", kind=kind)
                Draft202012Validator.check_schema(schema)
                schemas[kind] = Draft202012Validator(schema)
            for path in Path("examples").rglob("*.buddy"):
                source = path.read_text()
                if len(source) > 65536:
                    # Large panels use the local CLI. Exercise a complete first layer
                    # through the bounded protocol and round-trip all layers in Node.
                    assert source.lstrip().startswith(("painting ", "//")) and "painting " in source
                    source = source[:source.index("\nlayer ",source.index("\nlayer ")+1)]
                nodes = await call("parse", source=source)
                schemas[nodes[0]["kind"]].validate(nodes)
                result = await call("emit", nodes=nodes)
                assert (await call("check", **result))["ok"]
            trained = await call("train", source=Path("examples/ml/xor.buddy").read_text())
            assert trained["metrics"]["train"]["accuracy"] == 1
            print("Verified all five Buddy tools and five schemas with MCP", hello.protocolVersion)


if __name__ == "__main__":
    asyncio.run(main())
