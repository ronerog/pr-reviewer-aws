module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.17"

  name = local.name
  cidr = var.vpc_cidr
  azs  = local.azs

  private_subnets = [for i, _ in local.azs : cidrsubnet(var.vpc_cidr, 4, i)]
  public_subnets  = [for i, _ in local.azs : cidrsubnet(var.vpc_cidr, 4, i + 8)]

  # One NAT gateway instead of one per AZ. It is a single point of failure for
  # egress and a deliberate trade: this workload can tolerate a short outage,
  # and the second gateway costs more per month than the nodes.
  enable_nat_gateway = true
  single_nat_gateway = true
  enable_dns_hostnames = true

  # Tags the AWS Load Balancer Controller looks for when it places an ALB.
  public_subnet_tags = {
    "kubernetes.io/role/elb"                      = "1"
    "kubernetes.io/cluster/${local.name}"         = "shared"
  }
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb"             = "1"
    "kubernetes.io/cluster/${local.name}"         = "shared"
  }
}
