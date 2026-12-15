# syntax=docker/dockerfile:1
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
COPY global.json Metro.sln ./
COPY src/Metro.Domain/Metro.Domain.csproj src/Metro.Domain/
COPY src/Metro.Application/Metro.Application.csproj src/Metro.Application/
COPY src/Metro.Infrastructure/Metro.Infrastructure.csproj src/Metro.Infrastructure/
COPY src/Metro.API/Metro.API.csproj src/Metro.API/
# Restore only the API project (and its project references); test projects are
# intentionally excluded by .dockerignore and are not needed in the runtime image.
RUN dotnet restore src/Metro.API/Metro.API.csproj
COPY src/ src/
RUN dotnet publish src/Metro.API/Metro.API.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_ENVIRONMENT=Production
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
RUN adduser --disabled-password --gecos '' appuser && chown -R appuser /app
USER appuser
COPY --from=build /app/publish ./
ENTRYPOINT ["dotnet", "Metro.API.dll"]
